import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useI18n } from "@/lib/i18n";
import { ScanCamera } from "./ScanCamera";

/** Reads one barcode in a window. The camera mounts with the window's content, so its picture is there when reading starts. */
export function BarcodeScanner({ open, onClose, onResult }: { open: boolean; onClose: () => void; onResult: (code: string) => void }) {
  const { t } = useI18n();
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle className="font-display text-xl">{t("scanBarcode")}</DialogTitle>
        </DialogHeader>
        <ScanCamera continuous={false} onCode={onResult} onDone={onClose} />
      </DialogContent>
    </Dialog>
  );
}
