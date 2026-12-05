import { useEffect, useRef, useState } from "react";
import { Loader2, X } from "lucide-react";

// Usado só em navegadores sem leitor nativo de QR (ex.: Chrome no Windows).
const JSQR_URL = "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js";

type Decoder = (video: HTMLVideoElement) => Promise<string | null>;

function loadJsQr(): Promise<any> {
  const w = window as any;
  if (w.jsQR) return Promise.resolve(w.jsQR);
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = JSQR_URL;
    script.onload = () => (w.jsQR ? resolve(w.jsQR) : reject(new Error("leitor")));
    script.onerror = () => { script.remove(); reject(new Error("leitor")); };
    document.head.appendChild(script);
  });
}

async function createDecoder(): Promise<Decoder> {
  const Native = (window as any).BarcodeDetector;
  if (Native) {
    const formats: string[] = await Native.getSupportedFormats().catch(() => []);
    if (formats.includes("qr_code")) {
      const detector = new Native({ formats: ["qr_code"] });
      return async video => (await detector.detect(video))[0]?.rawValue ?? null;
    }
  }
  const jsQR = await loadJsQr();
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  return async video => {
    const scale = Math.min(1, 800 / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    return jsQR(image.data, image.width, image.height)?.data || null;
  };
}

export function QrScanner({ onDetected, onClose }: { onDetected: (text: string) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const detectedRef = useRef(onDetected);
  detectedRef.current = onDetected;
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: number | undefined;
    const stop = () => { stopped = true; window.clearTimeout(timer); stream?.getTracks().forEach(track => track.stop()); };

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        if (stopped) return stop();
        const video = videoRef.current!;
        video.srcObject = stream;
        await video.play();
        const decode = await createDecoder();
        if (stopped) return;
        setReady(true);
        const tick = async () => {
          const text = video.videoWidth ? await decode(video).catch(() => null) : null;
          if (stopped) return;
          if (text) { stop(); detectedRef.current(text); return; }
          timer = window.setTimeout(tick, 200);
        };
        tick();
      } catch (cause) {
        if (stopped) return;
        const name = cause instanceof Error ? cause.name : "";
        stop();
        setError(name === "NotAllowedError" ? "Permita o uso da câmera no navegador e tente de novo."
          : name === "NotFoundError" ? "Nenhuma câmera foi encontrada neste aparelho."
          : "Não foi possível abrir o leitor. Digite o token no campo abaixo.");
      }
    })();

    return stop;
  }, []);

  return (
    <div className="relative mt-4 overflow-hidden rounded-2xl border border-white/15 bg-black">
      {error ? <p className="p-5 pr-12 text-sm text-white">{error}</p> : (
        <div className="relative aspect-square">
          <video ref={videoRef} muted playsInline className="h-full w-full object-cover" />
          <div className="pointer-events-none absolute inset-[18%] rounded-2xl border-2 border-[#f97316]" />
          {!ready && <div className="absolute inset-0 grid place-items-center"><Loader2 className="h-7 w-7 animate-spin text-white" /></div>}
        </div>
      )}
      <button type="button" onClick={onClose} aria-label="Fechar câmera" className="absolute right-2 top-2 grid h-9 w-9 place-items-center rounded-xl bg-black/60 text-white"><X className="h-4 w-4" /></button>
    </div>
  );
}
