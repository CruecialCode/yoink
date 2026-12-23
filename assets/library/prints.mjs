// A common trim and two inks for all twelve covers.
export function print(i) {
  const repeat = (n, draw) => Array.from({ length: n }, (_, j) => draw(j, j / (n - 1))).join('');
  const stepped = (n, angle, form) => repeat(n, (_, t) => rotate(t * angle, form));
  const path = (d) => '<path d="' + d + '"/>';
  const circle = (x, y, r) => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '"/>';
  const rotate = (a, body) => '<g transform="rotate(' + a + ' 150 150)">' + body + '</g>';
  const art = [
    () =>
      rotate(
        -22,
        repeat(
          22,
          (j, t) =>
            '<ellipse cx="' +
            (85 + t * 118) +
            '" cy="152" rx="' +
            (31 + t * 27) +
            '" ry="' +
            (96 - 27 * Math.sin(t * 4.6 - 2)) +
            '"/>'
        )
      ),
    () => stepped(32, 348.75, path('M150 102 C219 106 241 66 208 40 Q196 30 170 34')),
    () =>
      rotate(
        -10,
        repeat(24, (j, t) =>
          path('M22 ' + (60 + t * 69) + ' C155 68 146 ' + (255 - 100 * t) + ' 274 ' + (255 - 124 * t))
        )
      ),
    () =>
      repeat(
        35,
        (j, t) =>
          '<g transform="translate(' +
          (23 + t * 250) +
          ' ' +
          (150 + 66 * Math.sin(5.8 * t - 0.8)) +
          ') rotate(' +
          47 * Math.sin(4 * t - 1) +
          ')"><ellipse rx="16" ry="65"/></g>'
      ),
    () =>
      repeat(
        40,
        (j, t) =>
          '<ellipse rx="' +
          (113 - 94 * t) +
          '" ry="' +
          (52 + 48 * t) +
          '" cx="150" cy="149" transform="rotate(' +
          t * 180 +
          ' 150 149)"/>'
      ),
    () =>
      repeat(23, (j, t) =>
        rotate(t * 90, '<rect x="50" y="50" height="200" width="200" rx="' + 80 * t + '"/>')
      ),
    () =>
      repeat(
        15,
        (j, t) =>
          '<g transform="translate(0 ' +
          136 * t +
          ')">' +
          path('M36 76 147 20 264 79 153 135Z M95 76 148 49 204 78 153 105Z') +
          '</g>'
      ),
    () =>
      '<text x="12" y="252" stroke="none" fill="currentColor" font-family="Georgia,Times New Roman,serif" font-weight="bold" font-size="346">A</text>' +
      '<path d="M25 275Q117 238 260 274M226 259 272 274 222 268" style="stroke:#d43d05;stroke-width:5"/>',
    () =>
      repeat(24, (j, t) =>
        path(
          'M22 ' +
            (144 + 74 * t) +
            'H52V' +
            (116 + 74 * t) +
            'H90V' +
            (74 + 74 * t) +
            'H125V' +
            (36 + 74 * t) +
            'H157V' +
            (61 + 74 * t) +
            'H188V' +
            (123 + 74 * t) +
            'H225V' +
            (170 + 74 * t) +
            'H276'
        )
      ),
    () =>
      repeat(20, (j, t) =>
        path(
          'M' +
            (32 + 42 * t) +
            ' 16 V108 Q' +
            (32 + 42 * t) +
            ' ' +
            (251 - 49 * t) +
            ' 165 ' +
            (251 - 49 * t) +
            ' H276 M' +
            (116 + 56 * t) +
            ' 16 V71 Q' +
            (116 + 56 * t) +
            ' ' +
            (160 - 58 * t) +
            ' 223 ' +
            (160 - 58 * t) +
            ' H276'
        )
      ),
    () => repeat(29, (j, t) => circle(150, 145 + 95 * t, 125 * (1 - t) + 2)),
    () =>
      repeat(18, (j, t) => circle(93 + 55 * t, 150, 78 - 37 * t)) +
      repeat(18, (j, t) => circle(207 - 55 * t, 150, 78 - 37 * t))
  ];
  return (
    '<svg class="print" viewBox="0 0 300 300" aria-hidden="true" stroke-width="2.3" stroke="currentColor" fill="none">' +
    art[i]() +
    '</svg>'
  );
}
