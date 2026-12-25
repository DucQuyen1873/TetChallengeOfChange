/**
 * Vẽ biểu đồ tiến bộ bằng SVG thuần (responsive, sắc nét trên Retina, không cần thư viện ngoài).
 */

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Vẽ biểu đồ đường đa chuỗi (Multi-series Line Chart)
 * @param {Object} opts
 * @param {Array<string>} opts.labels Nhãn trục X
 * @param {Array<{name: string, color: string, values: Array<number|null>, unit?: string}>} opts.series
 * @param {string} opts.unit Đơn vị trục Y
 * @param {string} opts.emptyText Thông báo khi chưa có dữ liệu
 */
export function renderLineChartSVG({ labels, series, unit = '', emptyText = 'Chưa có đủ dữ liệu để vẽ biểu đồ.' }) {
  const numericValues = [];
  for (const s of series) {
    for (const v of s.values) {
      if (v !== null && v !== undefined && Number.isFinite(v)) {
        numericValues.push(v);
      }
    }
  }

  if (numericValues.length === 0 || labels.length === 0) {
    return `<div class="chart-empty">${escapeHtml(emptyText)}</div>`;
  }

  const width = 360;
  const height = 190;
  const padL = 38;
  const padR = 16;
  const padT = 18;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  let minVal = Math.min(...numericValues);
  let maxVal = Math.max(...numericValues);
  if (minVal === maxVal) {
    minVal = Math.max(0, minVal - 2);
    maxVal = maxVal + 2;
  } else {
    const pad = (maxVal - minVal) * 0.14;
    minVal = Math.max(0, minVal - pad);
    maxVal = maxVal + pad;
  }

  const xFor = (i) => {
    if (labels.length === 1) return padL + plotW / 2;
    return padL + (i / (labels.length - 1)) * plotW;
  };
  const yFor = (val) => padT + plotH - ((val - minVal) / (maxVal - minVal)) * plotH;

  // 4 đường lưới ngang
  const gridLines = [];
  for (let i = 0; i <= 3; i++) {
    const frac = i / 3;
    const y = padT + plotH - frac * plotH;
    const val = minVal + frac * (maxVal - minVal);
    const labelVal = Math.abs(val) >= 100 ? Math.round(val) : Number(val.toFixed(1));
    gridLines.push(`
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${width - padR}" y2="${y.toFixed(1)}" class="chart-grid-line" />
      <text x="${padL - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" class="chart-axis-text">${labelVal}</text>
    `);
  }

  // Nhãn trục X (tránh chồng chữ nếu có nhiều điểm)
  const maxXLabels = 6;
  const stepX = Math.max(1, Math.ceil(labels.length / maxXLabels));
  const xLabelsSvg = labels
    .map((lbl, idx) => {
      if (idx !== 0 && idx !== labels.length - 1 && idx % stepX !== 0) return '';
      const x = xFor(idx);
      return `<text x="${x.toFixed(1)}" y="${height - 8}" text-anchor="middle" class="chart-axis-text">${escapeHtml(lbl)}</text>`;
    })
    .join('');

  // Các đường & điểm dữ liệu
  const seriesSvg = series
    .map((s) => {
      const pts = [];
      s.values.forEach((v, idx) => {
        if (v !== null && v !== undefined && Number.isFinite(v)) {
          pts.push({ x: xFor(idx), y: yFor(v), v, idx });
        }
      });
      if (pts.length === 0) return '';

      const pathD = pts
        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
        .join(' ');

      const areaD =
        series.length === 1 && pts.length > 1
          ? `${pathD} L ${pts[pts.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${pts[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
          : '';

      const circles = pts
        .map((p) => {
          const valStr = Number.isInteger(p.v) ? String(p.v) : p.v.toFixed(1);
          return `
            <circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" fill="${s.color}" stroke="var(--bg-card)" stroke-width="2" />
            ${
              pts.length <= 7
                ? `<text x="${p.x.toFixed(1)}" y="${(p.y - 8).toFixed(1)}" text-anchor="middle" class="chart-val-text" fill="${s.color}">${valStr}</text>`
                : ''
            }
          `;
        })
        .join('');

      return `
        ${areaD ? `<path d="${areaD}" fill="${s.color}" opacity="0.12" />` : ''}
        ${pts.length > 1 ? `<path d="${pathD}" fill="none" stroke="${s.color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />` : ''}
        ${circles}
      `;
    })
    .join('');

  const legend =
    series.length > 1
      ? `<div class="chart-legend">${series
          .map(
            (s) =>
              `<span class="chart-legend-item"><i style="background:${s.color}"></i>${escapeHtml(s.name)}</span>`
          )
          .join('')}</div>`
      : unit
        ? `<div class="chart-unit-hint">Đơn vị: ${escapeHtml(unit)}</div>`
        : '';

  return `
    ${legend}
    <div class="chart-wrap">
      <svg viewBox="0 0 ${width} ${height}" class="chart-svg" role="img" aria-label="Biểu đồ tiến bộ">
        ${gridLines.join('')}
        ${xLabelsSvg}
        ${seriesSvg}
      </svg>
    </div>
  `;
}
