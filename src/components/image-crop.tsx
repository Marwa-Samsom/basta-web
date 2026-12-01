'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Icon } from '@/components/icons';
import { useLocale, useT } from '@/components/locale';
import { num } from '@/lib/catalog';

/**
 * حوار قصّ الصورة — مكوّن 30 في لوحة المكوّنات (أُضيف لـ VD-05): الشعار 1:1 والغلاف 16:5.
 * اسحب الصورة داخل الإطار (أو بالأسهم)، وقرّب بالزرّين أو المنزلق. الناتج يُرسم على لوحة رسم
 * بمقاس الخادم نفسه (800×800 و 1600×500) فلا يقصّ الخادم شيئاً آخر، ولا مكتبة قصّ: سحب وتقريب
 * ولوحة رسم تكفي.
 */
export type CropKind = 'logo' | 'cover';

export const CROP_OUTPUT: Record<CropKind, { width: number; height: number }> = {
  logo: { width: 800, height: 800 },
  cover: { width: 1600, height: 500 },
};

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const STEP = 0.25;

interface Props {
  /** الملف المختار — null: الحوار مغلق */
  file: File | null;
  kind: CropKind;
  onCancel: () => void;
  onConfirm: (cropped: File) => void;
}

export function ImageCropDialog({ file, kind, onCancel, onConfirm }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (file && !el.open) el.showModal();
    if (!file && el.open) el.close();
  }, [file]);

  return (
    <dialog
      ref={dialog}
      className="confirm-dialog crop-dialog"
      aria-labelledby="crop-dialog-title"
      onClose={onCancel}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      {/* المفتاح بالملف: كل صورة تبدأ بتقريب 1 وإزاحة صفر بلا تأثير يصفّرهما */}
      {file ? <CropBody key={`${file.name}:${file.size}:${file.lastModified}:${kind}`} file={file} kind={kind} onCancel={onCancel} onConfirm={onConfirm} /> : null}
    </dialog>
  );
}

function CropBody({ file, kind, onCancel, onConfirm }: Props & { file: File }) {
  const t = useT();
  const locale = useLocale();
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [box, setBox] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [failed, setFailed] = useState(false);
  const out = CROP_OUTPUT[kind];

  // الصورة تُقرأ في الذاكرة (data:) — بلا رابط blob يُحرَّر في تنظيف تأثير يُعاد في الوضع الصارم
  useEffect(() => {
    const reader = new FileReader();
    reader.onload = () => setSrc(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => setFailed(true);
    reader.readAsDataURL(file);
    return () => reader.abort();
  }, [file]);

  // مقاس الإطار المعروض يتبع عرض الشاشة (الغلاف 480 على الحاسوب وأضيق على الهاتف) — المراقب يُبلغ أول مرة فور المراقبة
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  /** مقياس «يغطّي الإطار» عند التقريب 1 — الصورة لا تترك فراغاً في أي اتجاه */
  const base = natural && box.w ? Math.max(box.w / natural.w, box.h / natural.h) : 1;
  const scale = base * zoom;
  const shown = natural ? { w: natural.w * scale, h: natural.h * scale } : { w: 0, h: 0 };

  /** الإزاحة محصورة: حافة الصورة لا تدخل الإطار */
  const clamp = useCallback(
    (x: number, y: number, s = scale) => {
      if (!natural) return { x: 0, y: 0 };
      const mx = Math.max(0, (natural.w * s - box.w) / 2);
      const my = Math.max(0, (natural.h * s - box.h) / 2);
      return { x: Math.min(mx, Math.max(-mx, x)), y: Math.min(my, Math.max(-my, y)) };
    },
    [natural, box, scale],
  );

  function zoomTo(next: number): void {
    const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(next * 100) / 100));
    setZoom(z);
    setOffset((o) => clamp(o.x, o.y, base * z));
  }

  function onPointerDown(e: PointerEvent<HTMLDivElement>): void {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
  }
  function onPointerMove(e: PointerEvent<HTMLDivElement>): void {
    const d = drag.current;
    if (!d) return;
    setOffset(clamp(d.ox + e.clientX - d.x, d.oy + e.clientY - d.y));
  }
  function onPointerUp(): void {
    drag.current = null;
  }
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>): void {
    const step = e.shiftKey ? 20 : 5;
    const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const m = moves[e.key];
    if (m) {
      e.preventDefault();
      setOffset((o) => clamp(o.x + m[0], o.y + m[1]));
    } else if (e.key === '+' || e.key === '=') zoomTo(zoom + STEP);
    else if (e.key === '-') zoomTo(zoom - STEP);
  }

  /** موضع الصورة في الإطار ← المستطيل المقابل في الأصل، يُرسم بمقاس الناتج */
  const source = natural
    ? {
        x: (shown.w - box.w) / 2 - offset.x,
        y: (shown.h - box.h) / 2 - offset.y,
        w: box.w,
        h: box.h,
      }
    : null;
  /** بكسلات الأصل داخل الإطار أقل من مقاس الناتج: تُمطّ فتبدو غير حادّة */
  const lowRes = source ? source.w / scale < out.width * 0.75 : false;

  async function confirm(): Promise<void> {
    if (!natural || !source) return;
    const img = new Image();
    img.src = src ?? '';
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = out.width;
    canvas.height = out.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, source.x / scale, source.y / scale, source.w / scale, source.h / scale, 0, 0, out.width, out.height);
    // الشعار PNG يحفظ الشفافية، والغلاف JPEG أخفّ — والخادم يعيد ترميزهما WebP على أي حال
    const type = kind === 'logo' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.92));
    if (!blob) return;
    onConfirm(new File([blob], `${kind}.${kind === 'logo' ? 'png' : 'jpg'}`, { type }));
  }

  const title = kind === 'logo' ? t('اقصّ شعار المتجر — 1:1', 'Crop the shop logo — 1:1') : t('اقصّ غلاف المتجر — 16:5', 'Crop the shop cover — 16:5');

  return (
    <>
      <div className="confirm-dialog__head">
        <h2 className="confirm-dialog__title" id="crop-dialog-title">
          {title}
        </h2>
        <button type="button" className="icon-btn icon-btn--sm" aria-label={t('إغلاق', 'Close')} onClick={onCancel}>
          <Icon name="x" size={17} />
        </button>
      </div>
      <div className="confirm-dialog__body crop-dialog__body">
        <p className="crop-dialog__hint">
          {t('اسحب الصورة داخل الإطار، وقرّب بالزرّين.', 'Drag the image inside the frame and zoom with the two buttons.')}
        </p>
        <div
          ref={frame}
          className="crop-dialog__frame"
          data-kind={kind}
          role="img"
          tabIndex={0}
          aria-label={t('إطار القصّ — حرّك الصورة بالأسهم', 'Crop frame — move the image with the arrow keys')}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={onKeyDown}
        >
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={src}
              alt=""
              draggable={false}
              onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
              onError={() => setFailed(true)}
              style={{
                inlineSize: `${shown.w}px`,
                blockSize: `${shown.h}px`,
                transform: `translate(-50%, -50%) translate(${offset.x}px, ${offset.y}px)`,
                visibility: natural ? 'visible' : 'hidden',
              }}
            />
          ) : null}
        </div>
        {failed ? (
          <p className="crop-dialog__warn" data-tone="danger" role="alert">
            {t('تعذّرت قراءة الصورة في المتصفّح. جرّب JPEG أو PNG.', "The browser couldn't read this image. Try a JPEG or PNG.")}
          </p>
        ) : null}
        <div className="crop-dialog__zoom">
          <span className="crop-dialog__label">{t('التقريب', 'Zoom')}</span>
          <button type="button" className="icon-btn icon-btn--sm" aria-label={t('بعّد', 'Zoom out')} disabled={zoom <= MIN_ZOOM} onClick={() => zoomTo(zoom - STEP)}>
            <Icon name="minus" size={16} />
          </button>
          <input
            type="range"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.05}
            value={zoom}
            aria-label={t('التقريب', 'Zoom')}
            onChange={(e) => zoomTo(Number(e.target.value))}
          />
          <button type="button" className="icon-btn icon-btn--sm" aria-label={t('قرّب', 'Zoom in')} disabled={zoom >= MAX_ZOOM} onClick={() => zoomTo(zoom + STEP)}>
            <Icon name="plus" size={16} />
          </button>
          <span className="crop-dialog__value num" dir="ltr">
            {zoom.toFixed(2)}×
          </span>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => {
              setZoom(1);
              setOffset({ x: 0, y: 0 });
            }}
          >
            {t('أعد الضبط', 'Reset')}
          </button>
        </div>
        <div className="crop-dialog__out">
          <span className="crop-dialog__label">{t('الناتج', 'Output')}</span>
          <span className="num" dir="ltr">
            {num(out.width, locale)} × {num(out.height, locale)} px
          </span>
          <span className="crop-dialog__warn" data-tone={lowRes ? 'warning' : 'success'}>
            {lowRes ? t('دقة الصورة أقل من مقاس الناتج — قد تبدو غير حادّة', 'The image is smaller than the output — it may look soft') : t('الدقة كافية للنشر', 'Resolution is fine for publishing')}
          </span>
        </div>
      </div>
      <div className="confirm-dialog__foot">
        <button type="button" className="btn btn--secondary" onClick={onCancel}>
          {t('إلغاء', 'Cancel')}
        </button>
        <button type="button" className="btn btn--primary" disabled={!natural} onClick={() => void confirm()}>
          {t('احفظ الإطار', 'Save crop')}
        </button>
      </div>
    </>
  );
}
