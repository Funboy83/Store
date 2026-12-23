'use client';

import { useState, useTransition, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { DeviceCondition, RepairJob, Customer, UsedPart, UsedService, Service } from '@/lib/types';
import { Save, Phone, Mail, Search, Plus, AlertCircle, Wrench, Package, User, Smartphone, Stethoscope, Check, type LucideIcon } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { cn } from '@/lib/utils';
import { useRouter } from 'next/navigation';
import { AddableCombobox } from '@/components/inventory/addable-combobox';
import { getBrandOptions, addBrandOption } from '@/lib/actions/options';
import { addCustomer } from '@/lib/actions/customers';
import { createRepairJob } from '@/lib/actions/repair-jobs';
import { getWarrantiesForImei } from '@/lib/actions/warranties';
import { warrantyState, daysLeft } from '@/lib/warranty-utils';
import { normalizeImei, isValidImeiOrSerial } from '@/lib/imei';

import { 
  getCustomerSuggestions, 
  getCustomerByPhone,
  formatCustomerForDisplay 
} from '@/lib/repair-customer-integration';
import { 
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';

const deviceConditions: DeviceCondition[] = [
  'Scratched Screen',
  'Cracked Screen',
  'Dented Corner',
  'Water Damage',
  'Battery Issues',
  'Charging Port Damage',
  'Button Not Working',
  'Speaker Issues',
  'Camera Issues',
  'Other',
];

const commonProblems = [
  'Screen replacement',
  'Battery replacement',
  'Charging port',
  'Back glass',
  'Camera',
  'Speaker / mic',
  'Water damage',
  'No power',
];

function StepTitle({ step, icon: Icon, title, done }: { step: number; icon: LucideIcon; title: string; done: boolean }) {
  return (
    <CardTitle className="flex items-center gap-3">
      <span
        className={cn(
          'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold transition-colors',
          done ? 'bg-emerald-500 text-white' : 'bg-accent text-accent-foreground'
        )}
      >
        {done ? <Check className="h-4 w-4" /> : step}
      </span>
      <Icon className="h-5 w-5 text-muted-foreground" />
      <span>{title}</span>
    </CardTitle>
  );
}

export function NewJobForm() {
  const router = useRouter();
  const { toast } = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isPending, startTransition] = useTransition();
  
  // Dialog state for adding new customer
  const [isNewCustomerDialogOpen, setIsNewCustomerDialogOpen] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState('');
  const [newCustomerPhone, setNewCustomerPhone] = useState('');
  const [newCustomerEmail, setNewCustomerEmail] = useState('');
  
  // Form state
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [deviceMake, setDeviceMake] = useState('');
  const [deviceModel, setDeviceModel] = useState('');
  const [imei, setImei] = useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [warrantyNote, setWarrantyNote] = useState<string | null>(null);

  // Show whether this phone was sold by the store and is still under warranty
  const checkWarranty = async (...codes: string[]) => {
    const valid = [...new Set(codes.map(normalizeImei).filter(isValidImeiOrSerial))];
    if (valid.length === 0) { setWarrantyNote(null); return; }
    const warranties = await getWarrantiesForImei(valid);
    const w = warranties.find(x => x.status === 'active') || warranties[0];
    if (!w) { setWarrantyNote('No store warranty found for this device.'); return; }
    const state = warrantyState(w);
    setWarrantyNote(
      state === 'Active' || state === 'Expiring soon'
        ? `Under store warranty until ${w.endDate} (${daysLeft(w.endDate)} days left). Sold to ${w.customerName}${w.invoiceNumber ? ` on ${w.invoiceNumber}` : ''}.`
        : `Store warranty ${state.toLowerCase()} (ended ${w.endDate}).`
    );
  };
  const [problemDescription, setProblemDescription] = useState('');
  const [estimatedCost, setEstimatedCost] = useState('');
  const [selectedConditions, setSelectedConditions] = useState<DeviceCondition[]>([]);
  const [priority, setPriority] = useState<'Low' | 'Medium' | 'High' | 'Urgent'>('Medium');

  // Parts and Services state
  const [usedParts, setUsedParts] = useState<UsedPart[]>([]);
  const [usedServices, setUsedServices] = useState<UsedService[]>([]);

  const [customerSuggestions, setCustomerSuggestions] = useState<Customer[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [showCustomerSuggestions, setShowCustomerSuggestions] = useState(false);

  const handleConditionChange = (condition: DeviceCondition, checked: boolean) => {
    if (checked) {
      setSelectedConditions([...selectedConditions, condition]);
    } else {
      setSelectedConditions(selectedConditions.filter(c => c !== condition));
    }
  };



  // Handle IMEI input
  const handleImeiChange = (newImei: string) => {
    setImei(newImei);
  };



  // Handle customer search with debouncing
  const handleCustomerSearch = async (name: string) => {
    setCustomerName(name);
    
    // If user is typing a different name, clear the selected customer
    if (selectedCustomer && name !== selectedCustomer.name) {
      setSelectedCustomer(null);
    }
    
    // Hide suggestions when field is empty
    if (name.length === 0) {
      setShowCustomerSuggestions(false);
      setCustomerSuggestions([]);
      return;
    }
    
    if (name.length >= 2) {
      try {
        const suggestions = await getCustomerSuggestions(name);
        setCustomerSuggestions(suggestions);
        setShowCustomerSuggestions(suggestions.length > 0);
      } catch (error) {
        console.error('Error searching customers:', error);
        setCustomerSuggestions([]);
        setShowCustomerSuggestions(false);
      }
    } else {
      setCustomerSuggestions([]);
      setShowCustomerSuggestions(false);
    }
  };

  // Handle customer selection from suggestions
  const handleCustomerSelect = (customer: Customer) => {
    setSelectedCustomer(customer);
    setCustomerName(customer.name);
    setCustomerPhone(customer.phone);
    setCustomerEmail(customer.email || '');
    setShowCustomerSuggestions(false);
    setCustomerSuggestions([]);
  };

  // Handle email changes
  const handleEmailChange = (email: string) => {
    setCustomerEmail(email);
    
    // If user is changing email and it doesn't match selected customer, clear selection
    if (selectedCustomer && email !== selectedCustomer.email) {
      setSelectedCustomer(null);
    }
  };

  // Clear customer selection
  const handleClearCustomer = () => {
    setSelectedCustomer(null);
    setCustomerName('');
    setCustomerPhone('');
    setCustomerEmail('');
    setShowCustomerSuggestions(false);
    setCustomerSuggestions([]);
  };



  // Handle phone number changes
  const handlePhoneChange = async (phone: string) => {
    setCustomerPhone(phone);
    
    // If user is changing phone and it doesn't match selected customer, clear selection
    if (selectedCustomer && phone !== selectedCustomer.phone) {
      setSelectedCustomer(null);
    }
    
    // Only auto-lookup if no customer name is entered and phone is complete
    if (phone.replace(/\D/g, '').length >= 10 && !selectedCustomer && !customerName) {
      try {
        const existingCustomer = await getCustomerByPhone(phone);
        if (existingCustomer) {
          setSelectedCustomer(existingCustomer);
          setCustomerName(existingCustomer.name);
          setCustomerEmail(existingCustomer.email || '');
        }
      } catch (error) {
        console.error('Error looking up customer by phone:', error);
      }
    }
  };

  // Handle opening new customer dialog
  const handleAddNewCustomer = () => {
    setNewCustomerName(customerName);
    setNewCustomerPhone(customerPhone);
    setNewCustomerEmail(customerEmail);
    setIsNewCustomerDialogOpen(true);
  };

  // Handle creating new customer
  const handleCreateNewCustomer = () => {
    if (!newCustomerName || !newCustomerPhone) {
      toast({
        title: 'Error',
        description: 'Name and phone number are required.',
        variant: 'destructive',
      });
      return;
    }

    startTransition(async () => {
      try {
        // Create FormData to match the addCustomer function signature
        const formData = new FormData();
        formData.append('name', newCustomerName);
        formData.append('phone', newCustomerPhone);
        formData.append('email', newCustomerEmail || '');
        formData.append('notes', '');

        // Add customer to database
        const result = await addCustomer({}, formData);
        
        if (result.success) {
          // Create customer object for form state
          const newCustomer: Customer = {
            id: `new_${Date.now()}`, // Temporary ID - will be updated when form submits
            name: newCustomerName,
            phone: newCustomerPhone,
            email: newCustomerEmail || '',
            address: '',
            notes: '',
            createdAt: new Date().toISOString(),
            totalInvoices: 0,
            totalSpent: 0,
            debt: 0,
            status: 'active',
          };

          setSelectedCustomer(newCustomer);
          setCustomerName(newCustomer.name);
          setCustomerPhone(newCustomer.phone);
          setCustomerEmail(newCustomer.email || '');
          setIsNewCustomerDialogOpen(false);
          setNewCustomerName('');
          setNewCustomerPhone('');
          setNewCustomerEmail('');
          setShowCustomerSuggestions(false);

          toast({
            title: 'Customer Created',
            description: 'New customer added to database successfully.',
          });
        } else {
          // Handle validation errors
          let errorMessage = 'Please check your input.';
          if (result.errors) {
            const errors = Object.values(result.errors).flat();
            errorMessage = errors.join('. ');
          }
          
          toast({
            title: 'Validation Error',
            description: errorMessage,
            variant: 'destructive',
          });
        }
      } catch (error) {
        console.error('Error creating customer:', error);
        toast({
          title: 'Error',
          description: 'Failed to create customer. Please try again.',
          variant: 'destructive',
        });
      }
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Check for validation errors
    const validationErrors = getValidationErrors();
    if (validationErrors.length > 0) {
      toast({
        title: 'Missing Required Fields',
        description: `Please complete: ${validationErrors.join(', ')}`,
        variant: 'destructive',
      });
      return;
    }

    setIsSubmitting(true);

    try {
      // Create the repair job
      const result = await createRepairJob({
        customerName,
        customerPhone,
        customerEmail,
        deviceMake,
        deviceModel,
        imei,
        serialNumber,
        problemDescription,
        estimatedCost: parseFloat(estimatedCost),
        deviceConditions: selectedConditions,
        priority,
      });

      if (result.success) {
        toast({
          title: 'Success',
          description: `Repair job ${result.jobId} created successfully!`,
        });

        // Navigate back to repairs dashboard
        router.push('/dashboard/repairs');
      } else {
        toast({
          title: 'Error',
          description: result.error || 'Failed to create repair job.',
          variant: 'destructive',
        });
      }
    } catch (error) {
      console.error('Error creating job:', error);
      toast({
        title: 'Error',
        description: 'Failed to create repair job. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const isFormValid = () => {
    return customerName.trim() && 
           customerPhone.trim() && 
           deviceMake.trim() && 
           deviceModel.trim() && 
           problemDescription.trim() && 
           estimatedCost && 
           !isNaN(parseFloat(estimatedCost));
  };

  const getValidationErrors = () => {
    const errors = [];
    
    if (!customerName.trim()) errors.push('Customer Name');
    if (!customerPhone.trim()) errors.push('Phone Number');
    if (!deviceMake.trim()) errors.push('Device Make');
    if (!deviceModel.trim()) errors.push('Device Model');
    if (!problemDescription.trim()) errors.push('Problem Description');
    if (!estimatedCost) errors.push('Estimated Cost');
    else if (isNaN(parseFloat(estimatedCost))) errors.push('Valid Estimated Cost (numbers only)');
    return errors;
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <PageHeader
        icon={Wrench}
        title="New Repair Job"
        description="Three quick steps: who, which device, what's wrong."
      />

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Customer Information */}
        <Card>
          <CardHeader>
            <StepTitle step={1} icon={User} title="Customer" done={!!(customerName.trim() && customerPhone.trim())} />
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid md:grid-cols-2 gap-4">
              <div className="space-y-2 relative">
                <Label htmlFor="customerName">Customer Name *</Label>
                <div className="relative">
                  <Input
                    id="customerName"
                    value={customerName}
                    onChange={(e) => handleCustomerSearch(e.target.value)}
                    placeholder="Search existing customer or enter new name"
                    required
                  />
                  <Search className="absolute right-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                </div>
                
                {/* Customer Suggestions Dropdown */}
                {showCustomerSuggestions && (
                  <div className="absolute z-10 w-full mt-1 bg-white border border-gray-300 rounded-md shadow-lg">
                    {customerSuggestions.map((customer) => (
                      <div
                        key={customer.id}
                        className="px-4 py-2 hover:bg-gray-100 cursor-pointer border-b last:border-b-0"
                        onClick={() => handleCustomerSelect(customer)}
                      >
                        <div className="font-medium">{customer.name}</div>
                        <div className="text-sm text-gray-500">{customer.phone}</div>
                        {customer.email && (
                          <div className="text-sm text-gray-400">{customer.email}</div>
                        )}
                      </div>
                    ))}
                    <div
                      className="px-4 py-2 hover:bg-blue-50 cursor-pointer border-t bg-blue-25 text-blue-600 flex items-center space-x-2"
                      onClick={handleAddNewCustomer}
                    >
                      <Plus className="h-4 w-4" />
                      <span className="font-medium">Add New Customer...</span>
                    </div>
                  </div>
                )}
                
                {/* Add New Customer Button when no suggestions */}
                {!showCustomerSuggestions && customerName && customerName.length >= 2 && !selectedCustomer && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleAddNewCustomer}
                    className="w-full mt-2"
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    Add "{customerName}" as New Customer
                  </Button>
                )}
                
                {/* Quick Add New Customer Button */}
                {!customerName && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setNewCustomerName('');
                      setNewCustomerPhone('');
                      setNewCustomerEmail('');
                      setIsNewCustomerDialogOpen(true);
                    }}
                    className="text-blue-600 hover:text-blue-700 hover:bg-blue-50 p-2"
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    Add New Customer
                  </Button>
                )}
                
                {selectedCustomer && (
                  <div className="flex items-center justify-between">
                    <div className="text-sm text-green-600 flex items-center space-x-1">
                      <span>✓</span>
                      <span>Existing customer selected</span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleClearCustomer}
                      className="text-red-600 hover:text-red-700 hover:bg-red-50"
                    >
                      Clear
                    </Button>
                  </div>
                )}
              </div>
              
              <div className="space-y-2">
                <Label htmlFor="customerPhone">Phone Number *</Label>
                <Input
                  id="customerPhone"
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => handlePhoneChange(e.target.value)}
                  placeholder="(555) 123-4567"
                  required
                />
                {selectedCustomer && (
                  <div className="text-sm text-blue-600">
                    Customer found in database
                  </div>
                )}
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="customerEmail">Email Address (Optional)</Label>
              <Input
                id="customerEmail"
                type="email"
                value={customerEmail}
                onChange={(e) => handleEmailChange(e.target.value)}
                placeholder="john@email.com"
              />
            </div>
          </CardContent>
        </Card>

        {/* Device Information */}
        <Card>
          <CardHeader>
            <StepTitle step={2} icon={Smartphone} title="Device" done={!!(deviceMake.trim() && deviceModel.trim())} />
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <AddableCombobox
                  formControlName="deviceMake"
                  label="Device Make"
                  fetchOptions={getBrandOptions}
                  addOption={addBrandOption}
                  onChange={(value) => setDeviceMake(value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="deviceModel">Device Model *</Label>
                <Input
                  id="deviceModel"
                  value={deviceModel}
                  onChange={(e) => setDeviceModel(e.target.value)}
                  placeholder="Enter device model (e.g., iPhone 15 Pro, Galaxy S24 Ultra)"
                  required
                />
              </div>
            </div>
            
            <div className="grid md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="imei">IMEI (Optional)</Label>
                <Input
                  id="imei"
                  value={imei}
                  onChange={(e) => handleImeiChange(e.target.value)}
                  onBlur={() => checkWarranty(imei, serialNumber)}
                  placeholder="123456789012345 (Optional)"
                />
                {warrantyNote && <p className="text-sm text-muted-foreground">{warrantyNote}</p>}
              </div>
              <div className="space-y-2">
                <Label htmlFor="serialNumber">Serial Number (Optional)</Label>
                <Input
                  id="serialNumber"
                  value={serialNumber}
                  onChange={(e) => setSerialNumber(e.target.value)}
                  onBlur={() => checkWarranty(imei, serialNumber)}
                  placeholder="ABCD123456"
                />
              </div>
            </div>

            {/* Device Conditions */}
            <div className="space-y-3">
              <Label>Device condition <span className="font-normal text-muted-foreground">(tap all that apply)</span></Label>
              <div className="flex flex-wrap gap-2">
                {deviceConditions.map((condition) => {
                  const checked = selectedConditions.includes(condition);
                  return (
                    <button
                      key={condition}
                      type="button"
                      role="checkbox"
                      aria-checked={checked}
                      onClick={() => handleConditionChange(condition, !checked)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm font-medium transition-all',
                        checked
                          ? 'border-primary bg-accent text-accent-foreground ring-2 ring-primary/15'
                          : 'border-input bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground'
                      )}
                    >
                      {checked && <Check className="h-3.5 w-3.5" />}
                      {condition}
                    </button>
                  );
                })}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Problem Description & Cost */}
        <Card>
          <CardHeader>
            <StepTitle step={3} icon={Stethoscope} title="Problem & price" done={!!(problemDescription.trim() && estimatedCost && !isNaN(parseFloat(estimatedCost)))} />
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="problemDescription">Problem Description *</Label>
              <div className="flex flex-wrap gap-2 pb-1">
                {commonProblems.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() =>
                      setProblemDescription((prev) =>
                        prev.toLowerCase().includes(p.toLowerCase()) ? prev : prev.trim() ? `${prev.trim()}, ${p}` : p
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-full border border-dashed border-input px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/50 hover:bg-accent hover:text-accent-foreground"
                  >
                    <Plus className="h-3 w-3" />
                    {p}
                  </button>
                ))}
              </div>
              <Textarea
                id="problemDescription"
                value={problemDescription}
                onChange={(e) => setProblemDescription(e.target.value)}
                placeholder="Describe the issue with the device in detail..."
                rows={4}
                required
              />
            </div>
            
            <div className="grid md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="estimatedCost">Estimated Cost *</Label>
                <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span>
                <Input
                  className="pl-7 text-base font-semibold"
                  id="estimatedCost"
                  type="number"
                  step="0.01"
                  min="0"
                  value={estimatedCost}
                  onChange={(e) => setEstimatedCost(e.target.value)}
                  placeholder="150.00"
                  required
                />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Priority</Label>
                <div className="grid grid-cols-4 gap-1 rounded-xl border bg-muted/60 p-1">
                  {(['Low', 'Medium', 'High', 'Urgent'] as const).map((level) => (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setPriority(level)}
                      className={cn(
                        'rounded-lg py-1.5 text-sm font-medium transition-all',
                        priority === level
                          ? level === 'Urgent'
                            ? 'bg-rose-600 text-white shadow-soft'
                            : level === 'High'
                              ? 'bg-amber-500 text-white shadow-soft'
                              : 'bg-background text-foreground shadow-soft'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {level}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Sticky action bar: always visible, shows what is still missing */}
        <div className="sticky bottom-20 z-20 flex flex-col gap-3 rounded-2xl border bg-background/95 p-3 shadow-lift backdrop-blur sm:flex-row sm:items-center md:bottom-4">
          <div className="min-w-0 flex-1 px-1 text-sm">
            {isFormValid() ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700">
                <Check className="h-4 w-4" /> Ready to create
              </span>
            ) : (
              <span className="flex items-start gap-1.5 text-amber-700">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>Still needed: {getValidationErrors().join(', ')}</span>
              </span>
            )}
          </div>
          <div className="flex items-center justify-end gap-2">
          <Button 
            type="button" 
            variant="ghost"
            onClick={() => router.back()}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button 
            type="submit" 
            disabled={isSubmitting}
            size="lg"
            className="h-11"
          >
            <Save className="h-4 w-4 mr-2" />
            {isSubmitting ? 'Creating Job...' : 'Create Job'}
          </Button>
          </div>
        </div>
      </form>

      {/* New Customer Dialog */}
      <Dialog open={isNewCustomerDialogOpen} onOpenChange={setIsNewCustomerDialogOpen}>
        <DialogContent confirmClose="typing">
          <DialogHeader>
            <DialogTitle>Add New Customer</DialogTitle>
            <DialogDescription>
              Enter the details for the new customer to add them to your database.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-4 items-center gap-4">
              <Label htmlFor="new-customer-name" className="text-right">
                Name *
              </Label>
              <Input
                id="new-customer-name"
                value={newCustomerName}
                onChange={(e) => setNewCustomerName(e.target.value)}
                className="col-span-3"
                placeholder="Customer name"
              />
            </div>
            <div className="grid grid-cols-4 items-center gap-4">
              <Label htmlFor="new-customer-phone" className="text-right">
                Phone *
              </Label>
              <Input
                id="new-customer-phone"
                value={newCustomerPhone}
                onChange={(e) => setNewCustomerPhone(e.target.value)}
                className="col-span-3"
                placeholder="Phone number"
              />
            </div>
            <div className="grid grid-cols-4 items-center gap-4">
              <Label htmlFor="new-customer-email" className="text-right">
                Email
              </Label>
              <Input
                id="new-customer-email"
                type="email"
                value={newCustomerEmail}
                onChange={(e) => setNewCustomerEmail(e.target.value)}
                className="col-span-3"
                placeholder="Email address (optional)"
              />
            </div>
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="ghost">Cancel</Button>
            </DialogClose>
            <Button onClick={handleCreateNewCustomer} disabled={isPending}>
              {isPending ? 'Adding...' : 'Add Customer'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}