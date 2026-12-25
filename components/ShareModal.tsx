import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, ExternalLink, Loader2, QrCode, X } from 'lucide-react';

interface ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  shareUrl: string;
  name: string;
  photoCount: number;
  trackCount: number;
}

const slug = (value: string) =>
  value.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'tree';

const drawRoundedRect = (
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) => {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
};

const ShareModal: React.FC<ShareModalProps> = ({
  isOpen,
  onClose,
  shareUrl,
  name,
  photoCount,
  trackCount,
}) => {
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isOpen || !shareUrl) return;
    let cancelled = false;
    QRCode.toDataURL(shareUrl, {
      width: 720,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#07150d', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQr(url);
      })
      .catch(() => {
        if (!cancelled) setQr('');
      });
    return () => { cancelled = true; };
  }, [isOpen, shareUrl]);

  useEffect(() => {
    if (!isOpen) {
      setCopied(false);
      setQr('');
    }
    return () => {
      if (copyTimer.current) clearTimeout(copyTimer.current);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const copyLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const input = document.createElement('textarea');
      input.value = shareUrl;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      input.remove();
    }
    setCopied(true);
    if (copyTimer.current) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(false), 2200);
  };

  const downloadCard = async () => {
    if (!qr || !shareUrl) return;
    setDownloading(true);
    try {
      // Never let a slow/blocked webfont block the download
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => setTimeout(resolve, 1200)),
      ]);

      const width = 1080;
      const height = 1350;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Background
      ctx.fillStyle = '#07150d';
      ctx.fillRect(0, 0, width, height);

      const glow = ctx.createRadialGradient(width / 2, 360, 60, width / 2, 360, 760);
      glow.addColorStop(0, 'rgba(28, 189, 98, 0.35)');
      glow.addColorStop(0.55, 'rgba(15, 61, 36, 0.22)');
      glow.addColorStop(1, 'rgba(7, 21, 13, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      // Snow
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      for (let i = 0; i < 90; i++) {
        const x = (i * 137.5) % width;
        const y = (i * 223.7) % height;
        const r = 1 + ((i * 7) % 3);
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Gold border
      ctx.strokeStyle = 'rgba(242, 226, 78, 0.85)';
      ctx.lineWidth = 4;
      drawRoundedRect(ctx, 42, 42, width - 84, height - 84, 36);
      ctx.stroke();

      ctx.textAlign = 'center';

      // Greeting
      ctx.fillStyle = '#fff1a1';
      ctx.shadowColor = 'rgba(255, 241, 161, 0.45)';
      ctx.shadowBlur = 26;
      ctx.font = '104px "Great Vibes", cursive';
      ctx.fillText('Merry Christmas', width / 2, 240);
      if (name) {
        let nameSize = 88;
        ctx.font = `${nameSize}px "Great Vibes", cursive`;
        while (ctx.measureText(name).width > width - 160 && nameSize > 40) {
          nameSize -= 2;
          ctx.font = `${nameSize}px "Great Vibes", cursive`;
        }
        ctx.fillText(name, width / 2, 350);
      }
      ctx.shadowBlur = 0;

      // Subtitle
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.font = '28px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillText('A little tree full of our favourite memories', width / 2, 430);

      // Stats
      ctx.fillStyle = 'rgba(28, 189, 98, 0.9)';
      ctx.font = '600 24px system-ui, -apple-system, Segoe UI, sans-serif';
      const stats = [
        `${photoCount} ${photoCount === 1 ? 'memory' : 'memories'}`,
        `${trackCount} ${trackCount === 1 ? 'song' : 'songs'}`,
      ].join('   •   ');
      ctx.fillText(stats, width / 2, 490);

      // QR panel
      const qrSize = 520;
      const qrX = (width - qrSize) / 2;
      const qrY = 570;
      ctx.fillStyle = '#ffffff';
      drawRoundedRect(ctx, qrX - 24, qrY - 24, qrSize + 48, qrSize + 48, 32);
      ctx.fill();

      // Prefer the QR already rendered in the modal; fall back to loading it, with a timeout.
      const renderedQr = document.querySelector<HTMLImageElement>(
        '[role="dialog"] img[alt="QR code for your Christmas tree link"]'
      );
      let qrSource: CanvasImageSource | null =
        renderedQr && renderedQr.complete && renderedQr.naturalWidth > 0 ? renderedQr : null;

      if (!qrSource) {
        const image = new Image();
        image.src = qr;
        await Promise.race([
          new Promise<void>((resolve) => {
            if (image.complete && image.naturalWidth > 0) {
              resolve();
              return;
            }
            image.onload = () => resolve();
            image.onerror = () => resolve();
          }),
          new Promise<void>((resolve) => setTimeout(resolve, 2000)),
        ]);
        if (image.complete && image.naturalWidth > 0) qrSource = image;
      }

      if (qrSource) ctx.drawImage(qrSource, qrX, qrY, qrSize, qrSize);

      // Call to action
      ctx.fillStyle = '#fff1a1';
      ctx.font = '600 30px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillText('Scan to open our tree', width / 2, 1185);

      // Link: wrap by character so every line fits. Never truncate, or the fallback link breaks.
      const maxWidth = width - 160;
      const mono = (size: number) => `${size}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      const wrapLink = (text: string, size: number) => {
        ctx.font = mono(size);
        const lines: string[] = [];
        let current = '';
        for (const char of text) {
          const next = current + char;
          if (current && ctx.measureText(next).width > maxWidth) {
            lines.push(current);
            current = char;
          } else {
            current = next;
          }
        }
        if (current) lines.push(current);
        return lines;
      };

      let linkSize = 20;
      let linkLines = wrapLink(shareUrl, linkSize);
      while (linkLines.length > 3 && linkSize > 11) {
        linkSize -= 1;
        linkLines = wrapLink(shareUrl, linkSize);
      }

      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.font = mono(linkSize);
      const lineHeight = linkSize + 6;
      const totalHeight = (linkLines.length - 1) * lineHeight;
      const firstLineY = 1228 - totalHeight / 2;
      linkLines.forEach((line, index) => {
        ctx.fillText(line, width / 2, firstLineY + index * lineHeight);
      });

      const noteY = Math.min(1294, firstLineY + totalHeight + 38);
      ctx.fillStyle = 'rgba(255,255,255,0.38)';
      ctx.font = '17px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.fillText('or type the link if you prefer not to scan', width / 2, noteY);

      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const linkEl = document.createElement('a');
      linkEl.href = url;
      linkEl.download = `christmas-tree-card-${slug(name)}.png`;
      linkEl.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-label="Share your Christmas tree"
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className="relative w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-[2rem] border border-white/15 bg-[#0b1a12]/95 shadow-[0_30px_100px_rgba(0,0,0,0.8)] p-5 md:p-6">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 flex items-center justify-center w-9 h-9 rounded-full text-white/60 hover:text-white hover:bg-white/10 transition-colors"
          aria-label="Close share card"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 text-[#fff1a1] mb-1">
          <QrCode className="w-4 h-4" />
          <span className="text-[10px] uppercase tracking-[0.25em] font-bold">Share the magic</span>
        </div>
        <h2 className="text-2xl font-semibold text-white mb-1">Your tree is ready</h2>
        <p className="text-xs text-white/50 mb-5">
          Send this card to someone you love. They can scan the code or use the link below.
        </p>

        <div className="rounded-[1.5rem] border border-[#f2e24e]/20 bg-gradient-to-b from-[#123322] to-[#08150e] p-5 text-center shadow-inner">
          <p className="text-[#fff1a1] text-3xl leading-tight" style={{ fontFamily: "'Great Vibes', cursive" }}>
            Merry Christmas{name ? ` ${name}` : ''}!
          </p>
          <p className="mt-1 text-[10px] uppercase tracking-[0.22em] text-white/40 font-bold">
            Scan to open our tree
          </p>

          <div className="mt-4 mx-auto w-48 h-48 rounded-2xl bg-white p-2 shadow-[0_10px_40px_rgba(0,0,0,0.35)] flex items-center justify-center">
            {qr ? (
              <img src={qr} alt="QR code for your Christmas tree link" className="w-full h-full object-contain" />
            ) : (
              <Loader2 className="w-6 h-6 text-[#07150d] animate-spin" />
            )}
          </div>

          <div className="mt-3 flex items-center justify-center gap-3 text-[10px] text-white/40 font-medium">
            <span>{photoCount} {photoCount === 1 ? 'memory' : 'memories'}</span>
            <span className="w-1 h-1 rounded-full bg-white/20" />
            <span>{trackCount} {trackCount === 1 ? 'song' : 'songs'}</span>
          </div>
        </div>

        <div className="mt-4 rounded-xl border border-white/10 bg-white/5 px-3 py-2.5">
          <p className="text-[9px] uppercase tracking-[0.2em] text-white/35 font-bold mb-1">HTTPS link</p>
          <p className="text-[11px] leading-relaxed text-white/75 break-all select-all">{shareUrl}</p>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            onClick={copyLink}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-white/10 hover:bg-white/15 text-white text-xs font-semibold transition-colors border border-white/10"
          >
            {copied ? <Check className="w-4 h-4 text-[#1cbd62]" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copied' : 'Copy link'}
          </button>
          <button
            onClick={downloadCard}
            disabled={!qr || downloading}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-[#1cbd62] hover:bg-[#24d471] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold transition-colors shadow-[0_8px_30px_rgba(28,189,98,0.3)]"
          >
            {downloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            {downloading ? 'Making card' : 'Download card'}
          </button>
        </div>

        <a
          href={shareUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-[#fff1a1] hover:bg-white/5 text-xs font-semibold transition-colors"
        >
          <ExternalLink className="w-4 h-4" />
          Open the shared tree
        </a>

        <p className="mt-3 text-center text-[10px] leading-relaxed text-white/30">
          Anyone with this link can view the tree. Editing stays on this device, so keep this browser's data to update it later.
        </p>
      </div>
    </div>
  );
};

export default ShareModal;
