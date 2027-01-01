// Saved games are packed before they are kept, to about a fifth of their size.
// Five big villages fit in what a browser allows, and writing one takes no time
// that anybody could notice. The worker packs them with what the browser has
// built in. Opening one again is done here, all at once, so that the title can
// read a save without waiting.
export const MARK = 'z1:'
export const canPack = () => typeof CompressionStream === 'function' && typeof btoa === 'function'

// The text of a save as `z1:<when it was saved>:<the rest, packed>`.
export async function squeeze(text, time) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip')),
    bytes = new Uint8Array(await new Response(stream).arrayBuffer())
  let out = ''
  for (let i = 0; i < bytes.length; i += 8190) out += String.fromCharCode(...bytes.subarray(i, i + 8190))
  return MARK + time + ':' + btoa(out)
}
// The text again, whether or not it was packed. Throws if it has been damaged.
export function expand(text) {
  if (!text?.startsWith(MARK)) return text
  const packed = atob(text.slice(text.indexOf(':', MARK.length) + 1)),
    bytes = new Uint8Array(packed.length)
  for (let i = 0; i < packed.length; i++) bytes[i] = packed.charCodeAt(i)
  return new TextDecoder('utf-8', { fatal: true }).decode(gunzip(bytes))
}

// ------------------------------------------------------------------- unpacking
// Lengths and distances, as RFC 1951 lays them down.
const LENGTH = [
    3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195,
    227, 258,
  ],
  LONGER = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0],
  BACK = [
    1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073,
    4097, 6145, 8193, 12289, 16385, 24577,
  ],
  FURTHER = [
    0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13,
  ],
  ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]
// How many codes there are of each length, and what they stand for in order.
function codes(lengths) {
  const count = new Uint16Array(16),
    start = new Uint16Array(16),
    symbols = new Uint16Array(lengths.length)
  for (const n of lengths) count[n]++
  count[0] = 0
  for (let i = 1; i < 16; i++) start[i] = start[i - 1] + count[i - 1]
  lengths.forEach((n, i) => {
    if (n) symbols[start[n]++] = i
  })
  return { count, symbols }
}
const fixed = [
  codes(Array.from({ length: 288 }, (_, i) => (i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8))),
  codes(Array(30).fill(5)),
]
function gunzip(input) {
  const damaged = () => {
    throw Error('damaged')
  }
  if (input[0] !== 31 || input[1] !== 139 || input[2] !== 8 || input[3] || input.length < 18) damaged()
  const tail = new DataView(input.buffer, input.length - 8),
    size = tail.getUint32(4, true)
  // Nothing in this game is anywhere near this big.
  if (size > 6e7) damaged()
  const out = new Uint8Array(size)
  let at = 10,
    to = 0,
    held = 0,
    bits = 0
  const take = (n) => {
    while (bits < n) {
      if (at >= input.length - 8) damaged()
      held |= input[at++] << bits
      bits += 8
    }
    const v = held & ((1 << n) - 1)
    held >>>= n
    bits -= n
    return v
  }
  const read = ({ count, symbols }) => {
    let code = 0,
      first = 0,
      index = 0
    for (let n = 1; n < 16; n++) {
      code |= take(1)
      if (code - count[n] < first) return symbols[index + code - first]
      index += count[n]
      first = (first + count[n]) << 1
      code <<= 1
    }
    damaged()
  }
  for (let last = 0; !last;) {
    last = take(1)
    const kind = take(2)
    if (kind === 3) damaged()
    if (!kind) {
      held = bits = 0
      const n = input[at] | (input[at + 1] << 8)
      at += 4
      if (at + n > input.length - 8 || to + n > size) damaged()
      out.set(input.subarray(at, at + n), to)
      at += n
      to += n
      continue
    }
    let [letters, places] = fixed
    if (kind === 2) {
      const a = take(5) + 257,
        b = take(5) + 1,
        c = take(4) + 4,
        some = Array(19).fill(0),
        lengths = []
      for (let i = 0; i < c; i++) some[ORDER[i]] = take(3)
      const how = codes(some)
      while (lengths.length < a + b) {
        const v = read(how)
        if (v < 16) lengths.push(v)
        else if (v === 16) {
          if (!lengths.length) damaged()
          lengths.push(...Array(3 + take(2)).fill(lengths.at(-1)))
        } else lengths.push(...Array(v === 17 ? 3 + take(3) : 11 + take(7)).fill(0))
      }
      if (lengths.length > a + b) damaged()
      letters = codes(lengths.slice(0, a))
      places = codes(lengths.slice(a))
    }
    for (let v; (v = read(letters)) !== 256;) {
      if (v < 256) {
        if (to >= size) damaged()
        out[to++] = v
        continue
      }
      v -= 257
      if (v > 28) damaged()
      const n = LENGTH[v] + take(LONGER[v]),
        d = read(places)
      if (d > 29) damaged()
      const from = to - BACK[d] - take(FURTHER[d])
      if (from < 0 || to + n > size) damaged()
      for (let i = 0; i < n; i++) out[to++] = out[from + i]
    }
  }
  if (to !== size || check(out) !== tail.getUint32(0, true)) damaged()
  return out
}
// The sum gzip leaves at the end, so that one wrong letter is noticed.
let table
function check(bytes) {
  table ??= Uint32Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1
    return n
  })
  let sum = 0xffffffff
  for (const b of bytes) sum = (sum >>> 8) ^ table[(sum ^ b) & 255]
  return (sum ^ 0xffffffff) >>> 0
}
