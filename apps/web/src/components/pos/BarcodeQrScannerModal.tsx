import { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ModalDialog } from '@/components/ui/dialog';
import { useLocale } from '@/contexts/LocaleContext';
import { usePreferences } from '@/contexts/PreferencesContext';

interface BarcodeQrScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
}

export function BarcodeQrScannerModal({ open, onClose, onDetected }: BarcodeQrScannerModalProps) {
  const { t } = useLocale();
  const { playSound } = usePreferences();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    let stream: MediaStream | null = null;
    let rafId = 0;
    let cancelled = false;

    async function startCamera() {
      const Detector = (
        window as unknown as {
          BarcodeDetector?: new (opts: { formats: string[] }) => {
            detect: (el: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
          };
        }
      ).BarcodeDetector;

      if (!navigator.mediaDevices?.getUserMedia || !Detector) {
        setStatusMsg(t('pos.cameraUnavailable'));
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        const detector = new Detector({
          formats: ['qr_code', 'ean_13', 'ean_8', 'code_128', 'upc_a'],
        });
        setStatusMsg(null);

        const tick = async () => {
          if (cancelled || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes[0]?.rawValue) {
              playSound('scan');
              onDetected(codes[0].rawValue);
              onClose();
              return;
            }
          } catch {
            // Continue polling frames
          }
          rafId = requestAnimationFrame(() => void tick());
        };
        rafId = requestAnimationFrame(() => void tick());
      } catch {
        setStatusMsg(t('pos.cameraUnavailable'));
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      stream?.getTracks().forEach((tr) => tr.stop());
    };
  }, [open, onClose, onDetected, playSound, t]);

  return (
    <ModalDialog open={open} onClose={onClose} title={t('pos.cameraScan')}>
      <div className="space-y-3 text-xs">
        {statusMsg ? (
          <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-800">
            <Camera className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        ) : (
          <video
            ref={videoRef}
            className="w-full rounded-md border bg-slate-950"
            muted
            playsInline
          />
        )}
        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={onClose}>
            {t('close')}
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}
