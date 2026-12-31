"""Draws the big background words of the hero (assets/mark-*.svg) in the site's pixel lettering.
Each letter is a 7-row grid; every corner is rounded and diagonal pixels are joined.
Usage: python -I _preview/build_marks.py   (only needed to add or change a word)"""
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
FONT = {
    'R': '####. #...# #...# ####. #.#.. #..#. #...#', 'S': '.#### #.... #.... .###. ....# ....# ####.',
    'B': '####. #...# #...# ####. #...# #...# ####.', 'O': '.###. #...# #...# #...# #...# #...# .###.',
    'D': '####. #...# #...# #...# #...# #...# ####.', 'Y': '#...# #...# .#.#. ..#.. ..#.. ..#.. ..#..',
    'H': '#...# #...# #...# ##### #...# #...# #...#', 'I': '### .#. .#. .#. .#. .#. ###',
    'E': '##### #.... #.... ####. #.... #.... #####', 'L': '#.... #.... #.... #.... #.... #.... #####',
    'V': '#...# #...# #...# #...# .#.#. .#.#. ..#..', '0': '.###. #...# #...# #...# #...# #...# .###.',
    '1': '.#. ##. .#. .#. .#. .#. ###',
}
PX, R, GAP = 100, 44, 93


def outline(rows, left):
    on = {(x, y) for y, row in enumerate(rows) for x, c in enumerate(row) if c == '#'}
    edges = {}                                        # start point -> directions, the letter always on the right-hand side
    for x, y in on:
        for start, d, beside in (((x, y), (1, 0), (x, y - 1)), ((x + 1, y), (0, 1), (x + 1, y)),
                                 ((x + 1, y + 1), (-1, 0), (x, y + 1)), ((x, y + 1), (0, -1), (x - 1, y))):
            if beside not in on:
                edges.setdefault(start, []).append(d)
    path = ''
    while edges:
        start = p = next(iter(edges))
        start_d = d = edges[p][0]
        corners = []
        while True:
            edges[p].remove(d)
            if not edges[p]:
                del edges[p]
            p = (p[0] + d[0], p[1] + d[1])
            ways = edges.get(p, [])
            turn = (d[1], -d[0])                      # left first: keeps diagonal pixels joined
            new = turn if turn in ways else d if d in ways else ways[0] if ways else start_d
            if new != d:
                corners.append((p, d, new))
            if not ways:
                assert p == start
                break
            d = new
        for i, ((x, y), a, b) in enumerate(corners):
            x, y = left + x * PX, y * PX
            sweep = int(a[0] * b[1] - a[1] * b[0] > 0)
            path += f"{'L' if i else 'M'}{x - a[0] * R} {y - a[1] * R}A{R} {R} 0 0 {sweep} {x + b[0] * R} {y + b[1] * R}"
        path += 'Z'
    return path


for word in ('RS', '100', '11V', 'BODY', 'SHIELD'):
    left, path = 0, ''
    for letter in word:
        rows = FONT[letter].split()
        assert len(rows) == 7 and len({len(r) for r in rows}) == 1, letter
        path += outline(rows, left)
        left += len(rows[0]) * PX + GAP
    width = left - GAP
    (ROOT / f'assets/mark-{word.lower()}.svg').write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} 700" width="{width}" height="700"><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">'
        '<stop stop-color="#fff" stop-opacity=".36"/><stop offset="1" stop-color="#fff" stop-opacity=".1"/></linearGradient>'
        f'<path fill="url(#g)" fill-rule="evenodd" d="{path}"/></svg>', encoding='utf-8', newline='\n')
    print(word, width)
