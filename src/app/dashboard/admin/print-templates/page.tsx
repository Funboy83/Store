import { Alert, AlertDescription } from '@/components/ui/alert';
import { TemplateEditor } from '@/components/print-templates/template-editor';
import { getPrintSettings } from '@/lib/actions/print-settings';

export default async function PrintTemplatesPage() {
  const result = await getPrintSettings();
  // Without the saved templates an edit here would overwrite them with the originals
  if (!result.success) {
    return <Alert variant="destructive"><AlertDescription>{result.error} Reload the page to try again.</AlertDescription></Alert>;
  }
  return <TemplateEditor settings={result.settings} />;
}
