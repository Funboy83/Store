'use client';

import { useRef } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';

const MAX_WIDTH = 400;
const MAX_HEIGHT = 200;

/** Shrinks the picture so it is small enough to keep with the settings. */
async function toLogo(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, MAX_WIDTH / image.naturalWidth, MAX_HEIGHT / image.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function LogoField({ value, onChange }: { value: string; onChange: (logo: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const pick = async (file?: File) => {
    if (!file) return;
    try {
      onChange(await toLogo(file));
    } catch {
      toast({ title: "That picture can't be opened", description: 'Use a PNG or JPG file for the logo.', variant: 'destructive' });
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {value && <img src={value} alt="Shop logo" className="h-14 max-w-[10rem] rounded border bg-white object-contain p-1" />}
      <input ref={input} type="file" accept="image/*" className="hidden" aria-label="Logo file"
        onChange={e => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
      <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()}><ImagePlus className="mr-2 h-4 w-4" />{value ? 'Change logo' : 'Add logo'}</Button>
      {value && <Button type="button" variant="ghost" size="sm" onClick={() => onChange('')}><X className="mr-1 h-4 w-4" />Remove</Button>}
    </div>
  );
}
