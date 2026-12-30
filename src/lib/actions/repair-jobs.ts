'use server';

import { db, isConfigured } from '@/lib/firebase';
import { collection, serverTimestamp, doc, getDocs, query, updateDoc, getDoc, where, runTransaction, writeBatch, type DocumentData } from 'firebase/firestore';
import { RepairJob, JobStatus, DeviceCondition, RepairPaymentMethod, TenderDetail, UsedPart } from '@/lib/types';
import { revalidatePath } from 'next/cache';
import { digitsOnly } from '@/lib/search-utils';
import { canInvoiceJob, depositTotal, finalPriceLines, repairTotals } from '@/lib/repair-totals';
import { dateOrToday } from '@/lib/warranty-utils';
import { WALK_IN_CUSTOMER_ID } from '@/lib/walk-in';

const DATA_PATH = 'app-data/cellsmart-data';
const REPAIR_JOBS_COLLECTION = 'repair-jobs';

/** One saved job, with every date as text so it can be sent to the browser. */
function toJob(id: string, data: DocumentData): RepairJob {
  const iso = (value: any): string => value?.toDate?.()?.toISOString() || (typeof value === 'string' ? value : '');
  const now = new Date().toISOString();
  const rest = Object.fromEntries(Object.entries(data).map(([key, value]) => [key, value?.toDate ? iso(value) : value]));
  return {
    ...rest,
    id,
    deviceConditions: data.deviceConditions || [],
    technicianNotes: data.technicianNotes || [],
    internalNotes: data.internalNotes || [],
    usedParts: data.usedParts || [],
    usedServices: data.usedServices || [],
    createdAt: iso(data.createdAt) || now,
    updatedAt: iso(data.updatedAt) || now,
    completedAt: iso(data.completedAt),
    paidAt: iso(data.paidAt),
  } as RepairJob;
}

const tenderMethod = (method: RepairPaymentMethod): TenderDetail['method'] => (method === 'cash' ? 'Cash' : 'Card/Zelle/Wire');
const toCents = (amount: number) => Math.round(amount * 100);

function revalidateJob(id?: string) {
  revalidatePath('/dashboard/repairs');
  revalidatePath('/dashboard/jobs');
  revalidatePath('/dashboard/repair-customers');
  revalidatePath('/dashboard/finance');
  if (id) revalidatePath(`/dashboard/jobs/${id}`);
}

interface CreateRepairJobData {
  /** Set when the customer was picked from the list */
  customerId?: string;
  problems?: string[];
  passcode?: string;
  deposit?: { amount: number; method: RepairPaymentMethod };
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  deviceMake: string;
  deviceModel: string;
  imei?: string;
  serialNumber?: string;
  problemDescription: string;
  estimatedCost: number;
  deviceConditions: DeviceCondition[];
  priority: 'Low' | 'Medium' | 'High' | 'Urgent';
}

export async function getNextJobNumber(): Promise<number> {
  if (!isConfigured) {
    return 100; // Start from 100
  }

  try {
    const dataDocRef = doc(db, DATA_PATH);
    const repairJobsRef = collection(dataDocRef, REPAIR_JOBS_COLLECTION);
    const snapshot = await getDocs(repairJobsRef);

    if (snapshot.empty) {
      return 100; // Start from 100 for first job
    }

    let maxNumber = 99; // Start below 100
    snapshot.docs.forEach(docSnapshot => {
      const jobData = docSnapshot.data();
      if (jobData.jobId) {
        const currentNumber = parseInt(jobData.jobId, 10);
        if (!isNaN(currentNumber) && currentNumber > maxNumber) {
          maxNumber = currentNumber;
        }
      }
    });

    return maxNumber + 1;
  } catch (error) {
    console.error('Error fetching latest job number:', error);
    return 100; // Fallback to starting number
  }
}

export async function getNextJobPaymentNumber(): Promise<string> {
  if (!isConfigured) {
    return 'Job-100'; // Start from Job-100
  }

  try {
    // Check existing payment records in the finance system
    const dataDocRef = doc(db, DATA_PATH);
    const paymentsRef = collection(dataDocRef, 'payments');
    const snapshot = await getDocs(paymentsRef);

    if (snapshot.empty) {
      return 'Job-100'; // Start from Job-100 for first payment
    }

    let maxNumber = 99; // Start below 100
    snapshot.docs.forEach(docSnapshot => {
      const paymentData = docSnapshot.data();
      if (paymentData.jobPaymentId && paymentData.jobPaymentId.startsWith('Job-')) {
        // Extract number from Job-XXX format
        const numberPart = paymentData.jobPaymentId.replace('Job-', '');
        const currentNumber = parseInt(numberPart, 10);
        if (!isNaN(currentNumber) && currentNumber > maxNumber) {
          maxNumber = currentNumber;
        }
      }
    });

    return `Job-${maxNumber + 1}`;
  } catch (error) {
    console.error('Error fetching latest job payment number:', error);
    return 'Job-100'; // Fallback to starting number
  }
}

export async function getNextRepairInvoiceNumber(): Promise<string> {
  if (!isConfigured) {
    return 'REP-100'; // Start from REP-100
  }

  try {
    const dataDocRef = doc(db, DATA_PATH);
    const invoicesCollectionRef = collection(dataDocRef, 'invoices');
    const snapshot = await getDocs(invoicesCollectionRef);

    if (snapshot.empty) {
      return 'REP-100'; // Start from REP-100 for first repair invoice
    }

    let maxNumber = 99; // Start below 100
    snapshot.docs.forEach(docSnapshot => {
      const invoiceData = docSnapshot.data();
      if (invoiceData.invoiceNumber && invoiceData.invoiceNumber.startsWith('REP-')) {
        // Extract number from REP-XXX format
        const numberPart = invoiceData.invoiceNumber.replace('REP-', '');
        const currentNumber = parseInt(numberPart, 10);
        if (!isNaN(currentNumber) && currentNumber > maxNumber) {
          maxNumber = currentNumber;
        }
      }
    });

    return `REP-${maxNumber + 1}`;
  } catch (error) {
    console.error('Error fetching latest repair invoice number:', error);
    return 'REP-100'; // Fallback to starting number
  }
}

export async function createRepairJob(data: CreateRepairJobData): Promise<{ success: boolean; id?: string; jobId?: string; error?: string }> {
  if (!isConfigured) {
    return { success: false, error: 'Firebase is not configured.' };
  }

  const depositAmount = toCents(data.deposit?.amount || 0) / 100;
  if (!(data.estimatedCost >= 0)) return { success: false, error: 'Enter a price.' };
  if (depositAmount < 0 || depositAmount > data.estimatedCost) {
    return { success: false, error: 'The deposit is more than the price.' };
  }

  try {
    // Generate sequential job ID starting from 100
    const jobNumber = await getNextJobNumber();
    const jobId = `${jobNumber}`;

    // Link to the customer with this phone number, or add them so the job shows under their name
    let customerId = data.customerId || '';
    if (!customerId) try {
      const { getCustomers, quickAddCustomer } = await import('./customers');
      const phone = digitsOnly(data.customerPhone);
      const customers = await getCustomers();
      const existingCustomer = phone ? customers.find(c => digitsOnly(c.phone) === phone) : undefined;
      if (existingCustomer) {
        customerId = existingCustomer.id;
      } else {
        const added = await quickAddCustomer({
          name: data.customerName,
          phone: data.customerPhone,
          email: data.customerEmail,
        });
        if (added.success) customerId = added.customer.id;
      }
    } catch (error) {
      console.warn('Error looking up customer by phone:', error);
    }

    // Create the repair job document
    const repairJob: Omit<RepairJob, 'id'> = {
      jobId,
      customerId, // Now properly linked to existing customer if found
      customerName: data.customerName,
      customerPhone: data.customerPhone,
      deviceMake: data.deviceMake,
      deviceModel: data.deviceModel,
      imei: data.imei || '',
      serialNumber: data.serialNumber || '',
      problemDescription: data.problemDescription,
      problems: data.problems || [],
      passcode: data.passcode || '',
      deviceConditions: data.deviceConditions,
      status: 'Pending',
      priority: data.priority,
      estimatedCost: data.estimatedCost,
      actualCost: 0,
      technicianNotes: [],
      internalNotes: [],
      usedParts: [],
      usedServices: [], // Initialize empty services array
      laborCost: 0, // Legacy field - will be replaced by usedServices
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      estimatedCompletion: '',
      completedAt: '',
      invoiceGenerated: false,
      isPaid: false,
    };

    // Add to Firebase
    const dataDocRef = doc(db, DATA_PATH);
    const repairJobsRef = collection(dataDocRef, REPAIR_JOBS_COLLECTION);
    
    const jobRef = doc(repairJobsRef);
    const batch = writeBatch(db);
    const deposits: RepairJob['deposits'] = [];
    if (depositAmount > 0 && data.deposit) {
      const paymentRef = doc(collection(dataDocRef, 'payments'));
      batch.set(paymentRef, depositPayment({ id: jobRef.id, jobId, customerId }, depositAmount, data.deposit.method));
      deposits.push({ amount: depositAmount, method: data.deposit.method, at: new Date().toISOString(), paymentId: paymentRef.id });
    }
    batch.set(jobRef, {
      ...repairJob,
      deposits,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      dateReceived: serverTimestamp(),
    });
    await batch.commit();

    // Revalidate relevant pages
    revalidatePath('/dashboard/repairs');
    revalidatePath('/dashboard/jobs');
    revalidatePath('/dashboard/repair-customers');
    revalidatePath('/dashboard/customers'); // Update customer job counts

    return { success: true, id: jobRef.id, jobId };
  } catch (error) {
    console.error('Error creating repair job:', error);
    return { success: false, error: 'Failed to create repair job.' };
  }
}

export async function getRepairJobs(): Promise<RepairJob[]> {
  if (!isConfigured) {
    // Return mock data for development
    return [];
  }

  try {
    const dataDocRef = doc(db, DATA_PATH);
    const repairJobsRef = collection(dataDocRef, REPAIR_JOBS_COLLECTION);
    
    const snapshot = await getDocs(repairJobsRef);
    // The passcode is only needed on the job's own page
    const jobs: RepairJob[] = snapshot.docs.map(d => ({ ...toJob(d.id, d.data()), passcode: undefined }));

    // Sort by createdAt descending (newest first) client-side
    jobs.sort((a, b) => {
      const dateA = new Date(a.createdAt).getTime();
      const dateB = new Date(b.createdAt).getTime();
      return dateB - dateA;
    });

    return jobs;
  } catch (error) {
    console.error('Error fetching repair jobs:', error);
    return [];
  }
}

export async function getJobsByCustomerId(customerId: string): Promise<RepairJob[]> {
  if (!isConfigured) {
    // Return mock data for development
    return [];
  }

  try {
    const dataDocRef = doc(db, DATA_PATH);
    const repairJobsRef = collection(dataDocRef, REPAIR_JOBS_COLLECTION);
    
    // Query for jobs where customerId matches
    const q = query(repairJobsRef, where("customerId", "==", customerId));
    const snapshot = await getDocs(q);
    
    // The passcode is only needed on the job's own page
    const jobs: RepairJob[] = snapshot.docs.map(d => ({ ...toJob(d.id, d.data()), passcode: undefined }));

    // Sort by createdAt descending (newest first)
    jobs.sort((a, b) => {
      const dateA = new Date(a.createdAt).getTime();
      const dateB = new Date(b.createdAt).getTime();
      return dateB - dateA;
    });

    return jobs;
  } catch (error) {
    console.error('Error fetching repair jobs for customer:', error);
    return [];
  }
}

export async function updateRepairJobStatus(id: string, status: JobStatus): Promise<{ success: boolean; error?: string }> {
  // Paid needs the money recorded and Cancelled needs the parts and deposit settled
  if (status === 'Paid' || status === 'Cancelled') {
    return { success: false, error: 'Use Take payment or Cancel job for that.' };
  }
  return updateRepairJob(id, { status });
}

// Function to update general job details (not just status)
export async function updateRepairJob(
  jobId: string, 
  updates: Partial<Pick<RepairJob, 'deviceMake' | 'deviceModel' | 'imei' | 'passcode' | 'problemDescription' | 'estimatedCost' | 'status' | 'technicianNotes' | 'internalNotes' | 'usedServices'>>
): Promise<{ success: boolean; error?: string }> {
  if (!isConfigured) {
    return { success: false, error: 'Firebase is not configured.' };
  }

  try {
    const dataDocRef = doc(db, DATA_PATH);
    const jobRef = doc(dataDocRef, `${REPAIR_JOBS_COLLECTION}/${jobId}`);
    
    // Get current job to check status change
    const jobDoc = await getDoc(jobRef);
    if (!jobDoc.exists()) {
      return { success: false, error: 'Job not found.' };
    }

    const currentJob = jobDoc.data() as RepairJob;
    
    // Prevent editing paid jobs
    if (currentJob.isPaid) {
      return { success: false, error: 'Cannot edit a paid job.' };
    }
    const previousStatus = currentJob.status;

    const updateData: any = {
      ...updates,
      updatedAt: serverTimestamp(),
    };

    // A job becomes paid only by making its invoice, so the money is always recorded
    if (updates.status === 'Paid' || updates.status === 'Cancelled') {
      return { success: false, error: 'Use Take payment or Cancel job for that.' };
    }

    // Set completion date if status is being changed to completed
    if (updates.status === 'Completed' && previousStatus !== 'Completed') {
      updateData.completedAt = serverTimestamp();
    }

    await updateDoc(jobRef, updateData);

    // Parts are taken out of stock when they are added to the job, not here

    revalidatePath('/dashboard/repairs');
    revalidatePath('/dashboard/jobs');
    revalidatePath(`/dashboard/jobs/${jobId}`);

    return { success: true };
  } catch (error) {
    console.error('Error updating repair job:', error);
    return { success: false, error: 'Failed to update job.' };
  }
}

// Function to add a part to a repair job
export async function addPartToJob(
  jobId: string, 
  partId: string, 
  quantity: number = 1
): Promise<{ success: boolean; error?: string }> {
  if (!isConfigured) {
    return { success: false, error: 'Firebase is not configured.' };
  }

  try {
    // Get the job and part data
    const job = await getRepairJobById(jobId);
    if (!job) {
      return { success: false, error: 'Job not found.' };
    }

    // Import getPart function
    const { getPart } = await import('./parts');
    const partResult = await getPart(partId);
    if (!partResult.success || !partResult.part) {
      return { success: false, error: 'Part not found.' };
    }
    const part = partResult.part;

    // Deduct inventory using FIFO method
    console.log(`🔄 FIFO Inventory Deduction - Adding ${quantity} x ${part.name} to Job ${job.jobId}`);
    
    const { consumePartFromOldestBatch } = await import('./parts');
    const consumeResult = await consumePartFromOldestBatch(
      partId,
      quantity,
      job.id,
      `Added to repair job ${job.jobId} - ${job.customerName}`
    );

    if (!consumeResult.success) {
      console.error(`❌ Failed to deduct inventory for ${part.name}: ${consumeResult.error}`);
      return { 
        success: false, 
        error: `Cannot add part: ${consumeResult.error}` 
      };
    }

    console.log(`✅ Successfully deducted ${quantity} x ${part.name} from batch ${consumeResult.batchId}`);
    console.log(`📊 Remaining inventory: ${consumeResult.remainingQuantity} units`);

    // Check if part is already added to this job
    const existingPartIndex = job.usedParts?.findIndex((up: UsedPart) => up.partId === partId) ?? -1;
    
    let updatedUsedParts: UsedPart[];
    
    if (existingPartIndex >= 0) {
      // Update existing part quantity
      const existing = job.usedParts[existingPartIndex];
      const newQuantity = existing.quantity + quantity;
      const addedCost = (consumeResult.costPrice ?? part.avgCost) * quantity;
      updatedUsedParts = [...job.usedParts];
      updatedUsedParts[existingPartIndex] = {
        ...existing,
        quantity: newQuantity,
        cost: (existing.cost * existing.quantity + addedCost) / newQuantity,
        total: newQuantity * existing.price,
      };
    } else {
      // Add new part
      const newUsedPart: UsedPart = {
        partId: part.id,
        partName: part.name,
        quantity: quantity,
        cost: consumeResult.costPrice ?? part.avgCost,
        price: part.price,
        total: quantity * part.price,
      };
      updatedUsedParts = [...(job.usedParts || []), newUsedPart];
    }

    // Update the job with the new parts list
    const dataDocRef = doc(db, DATA_PATH);
    const jobRef = doc(dataDocRef, `${REPAIR_JOBS_COLLECTION}/${jobId}`);
    
    await updateDoc(jobRef, {
      usedParts: updatedUsedParts,
      updatedAt: serverTimestamp(),
    });

    revalidatePath('/dashboard/jobs');
    revalidatePath(`/dashboard/jobs/${jobId}`);
    revalidatePath('/dashboard/inventory');
    revalidatePath('/dashboard/parts');

    return { success: true };
  } catch (error) {
    console.error('Error adding part to job:', error);
    return { success: false, error: 'Failed to add part to job.' };
  }
}

// Function to remove a part from a repair job
export async function removePartFromJob(
  jobId: string, 
  partId: string, 
  quantityToRemove: number = 1
): Promise<{ success: boolean; error?: string }> {
  if (!isConfigured) {
    return { success: false, error: 'Firebase is not configured.' };
  }

  try {
    const job = await getRepairJobById(jobId);
    if (!job) {
      return { success: false, error: 'Job not found.' };
    }
    const existingPartIndex = job.usedParts?.findIndex((up: UsedPart) => up.partId === partId) ?? -1;
    
    if (existingPartIndex === -1) {
      return { success: false, error: 'Part not found in job.' };
    }

    let updatedUsedParts = [...(job.usedParts || [])];
    const currentPart = updatedUsedParts[existingPartIndex];
    
    // Determine actual quantity to remove
    const actualQuantityToRemove = Math.min(currentPart.quantity, quantityToRemove);
    
    // Restore inventory before updating job
    console.log(`🔄 Restoring Inventory - Removing ${actualQuantityToRemove} x ${currentPart.partName} from Job ${job.jobId}`);
    
    const { addPartStock } = await import('./parts');
    const restoreResult = await addPartStock(
      partId,
      actualQuantityToRemove,
      currentPart.cost, // Use the cost that was recorded when the part was added
      'Job Return', // Supplier field to indicate this is a return
      `Removed from repair job ${job.jobId} - ${job.customerName}`
    );

    if (!restoreResult.success) {
      console.error(`❌ Failed to restore inventory for ${currentPart.partName}: ${restoreResult.error}`);
      return { 
        success: false, 
        error: `Cannot remove part: ${restoreResult.error}` 
      };
    }

    console.log(`✅ Successfully restored ${actualQuantityToRemove} x ${currentPart.partName} to inventory`);

    if (currentPart.quantity <= quantityToRemove) {
      // Remove part entirely
      updatedUsedParts.splice(existingPartIndex, 1);
    } else {
      // Reduce quantity
      updatedUsedParts[existingPartIndex].quantity -= quantityToRemove;
      updatedUsedParts[existingPartIndex].total = updatedUsedParts[existingPartIndex].quantity * updatedUsedParts[existingPartIndex].price;
    }

    // Update the job
    const dataDocRef = doc(db, DATA_PATH);
    const jobRef = doc(dataDocRef, `${REPAIR_JOBS_COLLECTION}/${jobId}`);
    
    await updateDoc(jobRef, {
      usedParts: updatedUsedParts,
      updatedAt: serverTimestamp(),
    });

    revalidatePath('/dashboard/jobs');
    revalidatePath(`/dashboard/jobs/${jobId}`);
    revalidatePath('/dashboard/inventory');
    revalidatePath('/dashboard/parts');

    return { success: true };
  } catch (error) {
    console.error('Error removing part from job:', error);
    return { success: false, error: 'Failed to remove part from job.' };
  }
}

export async function getRepairJobStats() {
  try {
    const jobs = await getRepairJobs();
    console.log('Retrieved jobs for stats:', jobs.length);
    
    const jobStats = {
      total: jobs.length,
      waitingForParts: jobs.filter(job => job.status === 'Waiting for Parts').length,
      inProgress: jobs.filter(job => job.status === 'In Progress').length,
      readyForPickup: jobs.filter(job => job.status === 'Ready for Pickup').length,
      completed: jobs.filter(job => job.status === 'Completed').length,
      paid: jobs.filter(job => job.status === 'Paid').length,
    };

    // Calculate revenue
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const thisWeek = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const thisMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const paidJobs = jobs.filter(job => job.isPaid && job.completedAt);
    const chargedFor = (job: RepairJob) => job.totalAmount ?? repairTotals(job).totalAmount;
    
    const revenue = {
      today: paidJobs
        .filter(job => job.completedAt && new Date(job.completedAt) >= today)
        .reduce((sum, job) => sum + chargedFor(job), 0),
      thisWeek: paidJobs
        .filter(job => job.completedAt && new Date(job.completedAt) >= thisWeek)
        .reduce((sum, job) => sum + chargedFor(job), 0),
      thisMonth: paidJobs
        .filter(job => job.completedAt && new Date(job.completedAt) >= thisMonth)
        .reduce((sum, job) => sum + chargedFor(job), 0),
    };

    return {
      jobs: jobStats,
      revenue,
      recentJobs: jobs.slice(0, 10),
      pendingPickups: jobs.filter(job => job.status === 'Ready for Pickup' && !job.isPaid).slice(0, 5),
    };
  } catch (error) {
    console.error('Error getting repair job stats:', error);
    
    // Return empty stats as fallback
    return {
      jobs: {
        total: 0,
        waitingForParts: 0,
        inProgress: 0,
        readyForPickup: 0,
        completed: 0,
        paid: 0,
      },
      revenue: {
        today: 0,
        thisWeek: 0,
        thisMonth: 0,
      },
      recentJobs: [],
      pendingPickups: [],
    };
  }
}

export async function getRepairJobById(id: string): Promise<RepairJob | null> {
  if (!isConfigured) return null;
  try {
    const snap = await getDoc(doc(doc(db, DATA_PATH), REPAIR_JOBS_COLLECTION, id));
    return snap.exists() ? toJob(snap.id, snap.data()) : null;
  } catch (error) {
    console.error('Error fetching repair job by ID:', error);
    return null;
  }
}

function depositPayment(job: Pick<RepairJob, 'id' | 'jobId' | 'customerId'>, amount: number, method: RepairPaymentMethod) {
  const back = amount < 0;
  return {
    customerId: job.customerId || WALK_IN_CUSTOMER_ID,
    paymentDate: serverTimestamp(),
    recordedBy: 'system_repair',
    amountPaid: amount,
    type: back ? 'refund' : 'payment',
    appliedToInvoices: [],
    tenderDetails: [{ method: tenderMethod(method), amount: Math.abs(amount) }],
    notes: back ? `Deposit given back for repair job ${job.jobId}` : `Deposit for repair job ${job.jobId}`,
    repairJobId: job.id,
    repairDeposit: true,
  };
}

/** Takes a deposit, or gives one back when the amount is negative. */
export async function addRepairDeposit(id: string, amount: number, method: RepairPaymentMethod): Promise<{ success: boolean; error?: string }> {
  if (!isConfigured) return { success: false, error: 'Firebase is not configured.' };
  const rounded = toCents(amount) / 100;
  if (!rounded) return { success: false, error: 'Enter an amount.' };

  try {
    const dataDocRef = doc(db, DATA_PATH);
    const jobRef = doc(dataDocRef, REPAIR_JOBS_COLLECTION, id);
    const error = await runTransaction(db, async tx => {
      const snap = await tx.get(jobRef);
      if (!snap.exists()) return 'Job not found.';
      const job = toJob(snap.id, snap.data());
      if (job.isPaid) return 'This job is already paid.';
      if (rounded > 0 && job.status === 'Cancelled') return 'This job is cancelled.';
      const held = depositTotal(job);
      if (toCents(held + rounded) < 0) return `Only $${held.toFixed(2)} was left as a deposit.`;
      if (rounded > 0 && toCents(held + rounded) > toCents(repairTotals(job).totalAmount)) return 'The deposit is more than the price.';
      const paymentRef = doc(collection(dataDocRef, 'payments'));
      tx.set(paymentRef, depositPayment(job, rounded, method));
      tx.update(jobRef, {
        deposits: [...(job.deposits || []), { amount: rounded, method, at: new Date().toISOString(), paymentId: paymentRef.id }],
        updatedAt: serverTimestamp(),
      });
      return null;
    });
    if (error) return { success: false, error };
    revalidateJob(id);
    return { success: true };
  } catch (error) {
    console.error('Error saving repair deposit:', error);
    return { success: false, error: 'Failed to save the deposit.' };
  }
}

/** Closes a job that won't be repaired. The job stays in the list and can be reopened. */
export async function cancelRepairJob(id: string, returnParts: boolean): Promise<{ success: boolean; error?: string }> {
  const job = await getRepairJobById(id);
  if (!job) return { success: false, error: 'Job not found.' };
  if (job.isPaid) return { success: false, error: 'This job is already paid.' };
  if (depositTotal(job) > 0) return { success: false, error: 'Give the deposit back first.' };

  if (returnParts) {
    for (const part of job.usedParts) {
      const result = await removePartFromJob(id, part.partId, part.quantity);
      if (!result.success) return { success: false, error: `${part.partName}: ${result.error}` };
    }
  }
  try {
    const jobRef = doc(doc(db, DATA_PATH), REPAIR_JOBS_COLLECTION, id);
    await updateDoc(jobRef, { status: 'Cancelled', passcode: '', cancelledAt: serverTimestamp(), updatedAt: serverTimestamp() });
    revalidateJob(id);
    return { success: true };
  } catch (error) {
    console.error('Error cancelling repair job:', error);
    return { success: false, error: 'Failed to cancel the job.' };
  }
}

/**
 * Takes the payment and closes the job: one invoice for the final price, paid by any deposit
 * plus what is handed over now.
 */
export async function generateRepairInvoice(
  id: string,
  payment: {
    paymentMethod: RepairPaymentMethod;
    /** What the customer pays in total, deposit included. The screen shows it before asking. */
    finalPrice: number;
    /** Today in the store, from the browser */
    today?: string;
  }
): Promise<{ success: boolean; invoiceId?: string; invoiceNumber?: string; error?: string }> {
  if (!isConfigured) {
    return { success: false, error: 'Firebase is not configured.' };
  }
  if (!Number.isFinite(payment.finalPrice) || payment.finalPrice < 0) {
    return { success: false, error: 'Enter the price.' };
  }

  try {
    const dataDocRef = doc(db, DATA_PATH);
    const jobRef = doc(dataDocRef, REPAIR_JOBS_COLLECTION, id);
    const invoiceRef = doc(collection(dataDocRef, 'invoices'));
    const paymentRef = doc(collection(dataDocRef, 'payments'));
    const today = dateOrToday(payment.today);
    const [invoiceNumber, jobPaymentId] = await Promise.all([getNextRepairInvoiceNumber(), getNextJobPaymentNumber()]);

    // All or nothing, so a job can't end up charged twice or invoiced without being closed
    const error = await runTransaction(db, async tx => {
      const snap = await tx.get(jobRef);
      if (!snap.exists()) return 'Repair job not found.';
      const job = toJob(snap.id, snap.data());
      if (job.isPaid) return 'This job is already paid.';
      if (!canInvoiceJob(job)) return 'This job is cancelled. Reopen it first.';

      const { partsPrice, laborCost, adjustment, totalAmount } = finalPriceLines(job, payment.finalPrice);
      const deposit = depositTotal(job);
      const dueNow = (toCents(totalAmount) - toCents(deposit)) / 100;
      if (dueNow < 0) return `The deposit ($${deposit.toFixed(2)}) is more than the price. Give the difference back first.`;

      const customerId = job.customerId || WALK_IN_CUSTOMER_ID;
      const partsCost = job.usedParts.reduce((sum, p) => sum + p.cost * p.quantity, 0);
      const device = `${job.deviceMake} ${job.deviceModel}`.trim();
      const depositPaymentIds = (job.deposits || []).map(d => d.paymentId);
      const line = (itemId: string, productName: string, description: string, quantity: number, unitPrice: number, isCustom: boolean) =>
        ({ id: itemId, productName, description, quantity, unitPrice, total: toCents(unitPrice * quantity) / 100, isCustom });

      tx.set(invoiceRef, {
        customerId,
        customerName: job.customerName,
        customerPhone: job.customerPhone,
        jobId: job.jobId,
        deviceInfo: device,
        problemDescription: job.problemDescription,
        laborCost,
        partsCost: partsPrice,
        subtotal: totalAmount,
        tax: 0,
        total: totalAmount,
        depositPaid: deposit,
        paymentMethod: payment.paymentMethod,
        cashAmount: payment.paymentMethod === 'cash' ? dueNow : 0,
        cardAmount: payment.paymentMethod === 'cash' ? 0 : dueNow,
        profit: totalAmount - partsCost,
        type: 'repair_service',
        invoiceNumber,
        issueDate: today,
        dueDate: today,
        createdAt: serverTimestamp(),
        status: 'Paid',
        amountPaid: totalAmount,
        paymentIds: [...depositPaymentIds, ...(dueNow > 0 ? [paymentRef.id] : [])],
        items: [
          ...job.usedServices.map((s, i) => line(`service_${i + 1}`, s.serviceName, s.serviceDescription || '', s.quantity, s.price, true)),
          ...(job.usedServices.length === 0 && laborCost > 0
            ? [line('labor', `Repair Service - ${device}`, job.problemDescription, 1, laborCost, true)]
            : []),
          ...job.usedParts.map((p, i) => line(`part_${i + 1}`, p.partName, 'Replacement part', p.quantity, p.price, false)),
          ...(adjustment ? [line('adjustment', adjustment < 0 ? 'Discount' : 'Repair Service', '', 1, adjustment, true)] : []),
        ],
      });

      if (dueNow > 0) {
        tx.set(paymentRef, {
          customerId,
          paymentDate: serverTimestamp(),
          recordedBy: 'system_repair',
          amountPaid: dueNow,
          type: 'payment',
          appliedToInvoices: [invoiceRef.id],
          tenderDetails: [{ method: tenderMethod(payment.paymentMethod), amount: dueNow }],
          notes: `${jobPaymentId}: Repair service payment for Job ${job.jobId} - ${device}`,
          jobPaymentId,
          repairJobId: job.id,
        });
      }
      depositPaymentIds.forEach(pid => tx.update(doc(dataDocRef, 'payments', pid), { appliedToInvoices: [invoiceRef.id] }));

      tx.update(jobRef, {
        status: 'Paid',
        passcode: '',
        invoiceGenerated: true,
        isPaid: true,
        completedAt: serverTimestamp(),
        paidAt: serverTimestamp(),
        totalAmount,
        paymentMethod: payment.paymentMethod,
        invoiceId: invoiceRef.id,
        paymentId: jobPaymentId,
        updatedAt: serverTimestamp(),
      });
      return null;
    });
    if (error) return { success: false, error };

    revalidateJob(id);
    revalidatePath('/dashboard/invoices');
    return { success: true, invoiceId: invoiceRef.id, invoiceNumber };
  } catch (error) {
    console.error('Error generating repair invoice:', error);
    return { success: false, error: 'Failed to take the payment.' };
  }
}
