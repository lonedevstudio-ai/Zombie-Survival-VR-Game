export const axes = ['X', 'Y', 'Z', 'Pitch', 'Yaw', 'Roll']
export const unit = (n) => (n < 3 ? ' mm' : '°')
export const hints = [
  'Side to side',
  'Up and down',
  'Forward and back',
  'Tilt up or down',
  'Turn left or right',
  'Roll',
]
export const setupPages = ['adjust', 'watch', 'laser']

// A single texture is also used as the flat-screen reference sheet.
export function drawReadout(ctx, settings) {
  const { watch, lasers, side, axis, mode, lefty, changed, failed } = settings
  const mint = '#76f9dc',
    amber = '#ffca78',
    white = '#f2faf9',
    muted = '#afd2d3'
  const label = (text, x, y, size, color = white, align = 'left', bold = false) => {
    ctx.fillStyle = color
    ctx.font = (bold ? '600 ' : '') + size + 'px system-ui, sans-serif'
    ctx.textAlign = align
    ctx.fillText(text, x, y)
  }
  const box = (x, y, w, h, color) => {
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }
  box(0, 0, 1024, 1024, '#051821')
  ctx.strokeStyle = '#4fb9bf'
  ctx.lineWidth = 5
  ctx.strokeRect(4, 4, 1016, 1016)
  label('Where they are now', 44, 108, 50, white, 'left', true)
  label(
    failed ? 'Could not save' : changed ? 'Not saved yet' : 'Saved',
    978,
    106,
    32,
    changed || failed ? amber : mint,
    'right',
    true,
  )
  const cols = [...lasers, watch.v]
  const active = mode === 'laser' ? side : mode === 'watch' ? 2 : -1
  const centers = [411, 638, 874]
  box(38, 179, 948, 95, '#103c4c')
  label('Adjustment', 56, 237, 34, muted)
  for (const [i, txt] of ['Left dot', 'Right dot', 'Watch'].entries()) {
    label(txt, centers[i], i === 2 ? 220 : 237, 34, i === active ? amber : mint, 'center', true)
  }
  label((watch.side ? 'Right' : 'Left') + ' wrist', centers[2], 254, 26, muted, 'center')
  for (let k = 0; k < 6; k++) {
    const y = 274 + k * 91
    if (k % 2 === 0) box(38, y, 948, 91, '#0a2833')
    label(axes[k], 56, y + 41, 36, white, 'left', true)
    label(hints[k], 56, y + 74, 26, muted)
    for (let i = 0; i < 3; i++) {
      const focus = i === active && k === axis
      if (focus) box(centers[i] - 106, y + 6, 212, 79, '#493924')
      label(cols[i][k] + unit(k), centers[i], y + 59, 38, focus ? amber : white, 'center', true)
    }
  }
  box(38, 840, 948, 2, '#2f7484')
  label('Dots are measured from the fingertip, the watch from the wrist.', 44, 892, 29, muted)
  label('Changes show on your hands straight away. Save to keep them.', 44, 943, 30, mint)
  label((lefty ? 'Y' : 'B') + ' goes back.', 44, 992, 30, amber, 'left', true)
}
