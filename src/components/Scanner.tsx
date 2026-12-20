import { useEffect, useRef, useState } from 'react';

type Detector = { detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]> };

/** Camera barcode scanner: uses Chrome's built-in BarcodeDetector, falls back to ZXing. */
export default function Scanner({ onCode }: { onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const done = useRef(false);

  useEffect(() => {
    done.current = false;
    let stream: MediaStream | null = null;
    let timer: number | undefined;
    let stopZxing: (() => void) | undefined;
    const found = (code: string) => {
      if (done.current) return;
      done.current = true;
      navigator.vibrate?.(60);
      onCode(code);
    };

    (async () => {
      try {
        const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
        if (BD) {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
          const v = video.current!;
          v.srcObject = stream;
          await v.play();
          const det = new BD({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'] });
          const tick = async () => {
            if (done.current) return;
            try {
              const codes = await det.detect(v);
              if (codes[0]?.rawValue) return found(codes[0].rawValue);
            } catch { /* frame not ready */ }
            timer = window.setTimeout(tick, 200);
          };
          void tick();
        } else {
          const { BrowserMultiFormatReader } = await import('@zxing/browser');
          const reader = new BrowserMultiFormatReader();
          const controls = await reader.decodeFromVideoDevice(undefined, video.current!, (res) => {
            if (res) found(res.getText());
          });
          stopZxing = () => controls.stop();
        }
      } catch (e) {
        setError((e as Error).name === 'NotAllowedError' ? 'Camera access was blocked. Allow it in the browser settings, or type the barcode below.' : 'Could not start the camera. Type the barcode below instead.');
      }
    })();

    return () => {
      done.current = true;
      clearTimeout(timer);
      stopZxing?.();
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onCode]);

  return (
    <div>
      <video ref={video} className="scanner" playsInline muted />
      {error && <p className="small" style={{ color: 'var(--warn)' }}>{error}</p>}
    </div>
  );
}
