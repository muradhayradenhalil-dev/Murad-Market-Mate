import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useI18n } from "@/lib/i18n";

/** Camera barcode scanner; calls onResult once with the first code read. */
export function BarcodeScanner({ open, onClose, onResult }: { open: boolean; onClose: () => void; onResult: (code: string) => void }) {
  const { t } = useI18n();
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErr(false);
    let stop: (() => void) | undefined;
    let done = false;
    (async () => {
      try {
        const { BrowserMultiFormatReader } = await import("@zxing/browser");
        if (done || !video.current) return;
        const reader = new BrowserMultiFormatReader();
        const controls = await reader.decodeFromConstraints(
          { video: { facingMode: "environment" } },
          video.current,
          (res) => {
            if (res && !done) {
              done = true;
              controls.stop();
              onResult(res.getText());
            }
          },
        );
        stop = () => controls.stop();
        if (done) controls.stop();
      } catch {
        setErr(true);
      }
    })();
    return () => {
      done = true;
      stop?.();
    };
  }, [open, onResult]);

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-display text-xl">{t("scanBarcode")}</DialogTitle>
        </DialogHeader>
        {err ? (
          <p className="text-sm text-loss">{t("cameraError")}</p>
        ) : (
          <>
            <video ref={video} className="aspect-video w-full rounded-xl bg-black object-cover" muted playsInline />
            <p className="text-sm text-muted-foreground">{t("scanHint")}</p>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
