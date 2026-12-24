// Il rosone delle banconote: poche curve sfasate che si intrecciano.
const paths = [[9, 0.34, 10], [14, 0.2, 7]].flatMap(([petals, depth, copies], ring) =>
  Array.from({ length: copies }, (_, c) => {
    const R = ring ? 62 : 100, phase = (c / copies) * Math.PI * 2
    let d = ''
    for (let i = 0; i <= 260; i++) {
      const t = (i / 260) * Math.PI * 2, r = R * (1 + depth * Math.sin(petals * t + phase))
      d += (i ? 'L' : 'M') + (r * Math.cos(t)).toFixed(1) + ' ' + (r * Math.sin(t)).toFixed(1)
    }
    return d + 'Z'
  }))
export const Guilloche = () => <svg className="guilloche" viewBox="-140 -140 280 280" aria-hidden>{paths.map((d, i) => <path key={i} d={d} />)}</svg>
