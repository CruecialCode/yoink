// Shared by the gallery and the editable, offline sleeve.
export function printCover(canvas, art, name, number, bits) {
  const [large, light, close] = [...bits].map(Number);
  const ink = light ? '#121214' : '#fff2dd';
  const paper = light ? '#f2e7d1' : '#101114';
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.save();
  ctx.scale(canvas.width / 1200, canvas.height / 1200);
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, 1200, 1200);
  const accent = light ? '#ab340c' : '#ff7f43';
  const family = '"DM Sans", Arial, sans-serif';
  function line(text, x, y, size, weight, spacing, align = 'left', maxWidth = 1080) {
    ctx.font = weight + ' ' + size + 'px ' + family;
    ctx.letterSpacing = spacing + 'px';
    ctx.textAlign = align;
    ctx.fillText(text, x, y, maxWidth);
  }
  ctx.fillStyle = ink;
  line('yoink', 52, 78, 48, 900, -3);
  line('GLASS   /   STUDIES', 600, 74, 26, 600, 1.55, 'center');
  line('YS   0' + number, 1146, 74, 28, 600, 0.4, 'right');
  ctx.fillRect(55, 110, 1090, 2);
  // Only the title size changes here. The picture window stays fixed.
  line(name, large ? 43 : 51, large ? 345 : 272, large ? 281 : 104, 530, large ? -20 : -6, 'left', 892);
  ctx.fillStyle = accent;
  const code = number * 55;
  for (let i = 0; i < 11; i++) {
    const h = 8 + 50 * Math.abs(Math.sin(i * 0.62 + code) * Math.cos(i * 0.153 + code));
    ctx.fillRect(1002 + i * 13, 238 - h / 2, 6, h);
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(55, 391, 1090, 698);
  ctx.clip();
  const base = Math.min(1090 / art.naturalWidth, 698 / art.naturalHeight);
  const scale = base * (close ? 2.06 : 1);
  const w = art.naturalWidth * scale,
    h = art.naturalHeight * scale;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(art, (1200 - w) / 2, 740 - h / 2, w, h);
  ctx.restore();
  ctx.fillStyle = ink;
  ctx.fillRect(55, 1113, 1090, 2);
  line('33 ⅓ RPM', 55, 1167, 25, 610, 0.8);
  line('STEREO', 1146, 1167, 25, 610, 2.4, 'right');
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(600 + side * 18, 1158, 14, 0, Math.PI * 2);
    ctx.arc(600 + side * 45, 1149, 8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
