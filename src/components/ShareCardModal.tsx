import { useEffect, useRef, useState } from 'react';
import { Download, Image as ImageIcon, Smartphone, Square, X } from 'lucide-react';
import { formatTournamentDate, formatTournamentType } from '../lib/formatters';
import type { Tournament } from '../types/database';

interface ShareCardModalProps {
  open: boolean;
  tournament: Tournament;
  approvedCount: number;
  onClose: () => void;
}

type CardAspect = 'square' | 'story';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  words.forEach((word) => {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  });
  if (current) lines.push(current);
  return lines;
}

export function ShareCardModal({
  open,
  tournament,
  approvedCount,
  onClose,
}: ShareCardModalProps) {
  const [aspect, setAspect] = useState<CardAspect>('square');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const remainingSpots = Math.max(0, tournament.max_players - approvedCount);

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = 1080;
    const height = aspect === 'square' ? 1080 : 1920;
    canvas.width = width;
    canvas.height = height;

    // Fond officiel bleu nuit cobalt eFootball
    const bgGrad = ctx.createLinearGradient(0, 0, width, height);
    bgGrad.addColorStop(0, '#04081A');
    bgGrad.addColorStop(0.5, '#09194D');
    bgGrad.addColorStop(1, '#050B24');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Halo bleu royal + or eFootball subtil
    const radGrad = ctx.createRadialGradient(
      width * 0.85,
      height * 0.16,
      40,
      width * 0.85,
      height * 0.16,
      width * 0.72
    );
    radGrad.addColorStop(0, 'rgba(30, 79, 216, 0.42)');
    radGrad.addColorStop(1, 'rgba(30, 79, 216, 0)');
    ctx.fillStyle = radGrad;
    ctx.fillRect(0, 0, width, height);

    // Lignes géométriques terrain
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(width / 2, height * 0.55, width * 0.34, 0, Math.PI * 2);
    ctx.stroke();

    // Carte principale
    const padX = 72;
    const padY = aspect === 'square' ? 72 : 160;
    const cardW = width - padX * 2;
    const cardH = height - padY * 2;

    ctx.fillStyle = 'rgba(7, 17, 52, 0.92)';
    drawRoundedRect(ctx, padX, padY, cardW, cardH, 36);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 230, 0, 0.5)';
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, padX, padY, cardW, cardH, 36);
    ctx.stroke();

    // En-tête marque
    const innerX = padX + 64;
    const innerW = cardW - 128;
    let cursorY = padY + 96;

    ctx.fillStyle = '#FFE600';
    ctx.font = '700 28px "Chakra Petch", sans-serif';
    ctx.fillText('eFOOT TOURNAMENT MANAGER', innerX, cursorY);

    cursorY += 52;
    ctx.fillStyle = '#B8C4E0';
    ctx.font = '600 26px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      `eFootball Mobile · ${formatTournamentType(tournament.format)} · En ligne`,
      innerX,
      cursorY
    );

    // Nom du tournoi
    cursorY += aspect === 'square' ? 110 : 170;
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 68px "Chakra Petch", sans-serif';
    const titleLines = wrapText(ctx, tournament.name.toUpperCase(), innerW).slice(0, 3);
    titleLines.forEach((line) => {
      ctx.fillText(line, innerX, cursorY);
      cursorY += 82;
    });

    // Blocs d'information (Date & Places restantes)
    const blockStartY =
      aspect === 'square' ? padY + cardH - 360 : padY + cardH - 540;
    const boxH = aspect === 'square' ? 140 : 165;

    // Bloc Date
    ctx.fillStyle = '#050B24';
    drawRoundedRect(ctx, innerX, blockStartY, innerW, boxH, 24);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.1)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#B8C4E0';
    ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('DATE DE DÉBUT', innerX + 36, blockStartY + 52);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 36px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(
      formatTournamentDate(tournament.start_date),
      innerX + 36,
      blockStartY + 108
    );

    // Bloc Places restantes + Entrée gratuite
    const row2Y = blockStartY + boxH + 24;
    const halfW = (innerW - 24) / 2;

    ctx.fillStyle = '#050B24';
    drawRoundedRect(ctx, innerX, row2Y, halfW, boxH, 24);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#B8C4E0';
    ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('PLACES RESTANTES', innerX + 32, row2Y + 52);
    ctx.fillStyle = remainingSpots > 0 ? '#FFE600' : '#F87171';
    ctx.font = '700 40px "JetBrains Mono", monospace';
    ctx.fillText(
      `${remainingSpots} / ${tournament.max_players}`,
      innerX + 32,
      row2Y + 110
    );

    // Bloc Récompense
    const rightX = innerX + halfW + 24;
    ctx.fillStyle = '#050B24';
    drawRoundedRect(ctx, rightX, row2Y, halfW, boxH, 24);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#B8C4E0';
    ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('RÉCOMPENSE', rightX + 32, row2Y + 52);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 30px "Plus Jakarta Sans", sans-serif';
    const rewardText = (tournament.reward_text?.trim() || 'Titre de champion').slice(0, 22);
    ctx.fillText(rewardText, rightX + 32, row2Y + 108);

    // Pied de carte
    ctx.fillStyle = '#FFE600';
    ctx.font = '700 26px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('ENTRÉE GRATUITE · INSCRIPTIONS OUVERTES', innerX, padY + cardH - 46);
  }, [open, aspect, tournament, approvedCount, remainingSpots]);

  if (!open) return null;

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    const safeName = tournament.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-|-$/g, '');
    a.download = `${safeName || 'tournoi'}-${aspect}.png`;
    a.click();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-card-title"
    >
      <div className="w-full sm:max-w-lg bg-[#091540] rounded-t-3xl sm:rounded-2xl border border-white/15 max-h-[92vh] flex flex-col animate-enter">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <ImageIcon className="w-5 h-5 text-[#FFE600]" />
            <h2 id="share-card-title" className="text-base font-bold text-white">
              Image à partager
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="min-h-[48px] min-w-[48px] flex items-center justify-center rounded-xl text-[#B8C4E0] hover:text-white -mr-2"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto">
          {/* Sélecteur de format */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#050B24] rounded-xl border border-white/[0.08]">
            <button
              type="button"
              onClick={() => setAspect('square')}
              className={`min-h-[48px] rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
                aspect === 'square'
                  ? 'bg-[#FFE600] text-[#050B24] font-bold'
                  : 'text-[#B8C4E0] hover:text-white'
              }`}
            >
              <Square className="w-4 h-4" />
              <span>Format Carré (1:1)</span>
            </button>
            <button
              type="button"
              onClick={() => setAspect('story')}
              className={`min-h-[48px] rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
                aspect === 'story'
                  ? 'bg-[#FFE600] text-[#050B24] font-bold'
                  : 'text-[#B8C4E0] hover:text-white'
              }`}
            >
              <Smartphone className="w-4 h-4" />
              <span>Format Story (9:16)</span>
            </button>
          </div>

          <div className="bg-[#050B24] rounded-2xl p-3 border border-white/[0.08] flex justify-center">
            <canvas
              ref={canvasRef}
              className={`rounded-xl border border-white/10 max-w-full ${
                aspect === 'square' ? 'w-72 h-72' : 'w-48 h-[340px]'
              }`}
            />
          </div>

          <button
            type="button"
            onClick={handleDownload}
            className="w-full min-h-[48px] rounded-xl hud-btn-primary text-[#050B24] text-sm font-bold flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>Télécharger l’image (.png)</span>
          </button>
        </div>
      </div>
    </div>
  );
}
