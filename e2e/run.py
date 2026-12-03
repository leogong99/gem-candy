"""闪糖物语 端到端自动测试:无头 Chrome + 真实鼠标事件。用法: python3 e2e/run.py [url]"""
import json, random, sys, time
from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:5199/'
results = []
errors = []

def check(name, ok, detail=''):
    results.append((name, bool(ok), detail))
    print(('PASS ' if ok else 'FAIL ') + name + (f'  -- {detail}' if detail and not ok else ''), flush=True)

STATE_JS = """() => {
  const g = window.__gc.game, b = g.board;
  return { rows: b.rows, cols: b.cols, cells: [...b.cells], ice: [...b.ice], sp: [...b.specials],
           star: [...b.star], fuse: [...b.fuse], rock: [...b.rock],
           moves: g.movesLeft, status: g.status, score: g.tally.score, busy: window.__gc.busy };
}"""

# 每个球的 3D 位置必须落在自己的格子里;球的颜色必须等于棋盘数据
MESH_JS = """() => {
  const v = window.__gc.view, g = window.__gc.game, b = g.board, bad = [];
  for (let r = 0; r < b.rows; r++) for (let c = 0; c < b.cols; c++) {
    const i = r * b.cols + c, m = v.meshes[i];
    if (!m) continue;
    const p = v.cellPos(r, c);
    if (Math.abs(m.position.x - p.x) > 0.06 || Math.abs(m.position.y - p.y) > 0.06) bad.push(`(${r},${c}) pos=${m.position.x.toFixed(2)},${m.position.y.toFixed(2)} want=${p.x.toFixed(2)},${p.y.toFixed(2)}`);
    else if (b.cells[i] >= 0 && m.userData.type !== undefined && m.userData.type !== b.cells[i]) bad.push(`(${r},${c}) type ${m.userData.type} != ${b.cells[i]}`);
  }
  let n = 0; v.meshes.forEach((m) => { if (m) n++; });
  return { bad, n };
}"""

def main():
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True,
                                args=['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'])

        def new_page(w=240, h=420):
            ctx = br.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1, has_touch=False)
            pg = ctx.new_page()
            pg.on('console', lambda m: errors.append(f'console.{m.type}: {m.text}') if m.type == 'error' else None)
            pg.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
            return pg

        def load(pg, level, seed=11, extra=''):
            pg.goto(f'{BASE}?test=1&level={level}&seed={seed}{extra}')
            pg.wait_for_function('() => window.__gc && window.__gc.game && window.__gc.game.board', timeout=30000)
            pg.wait_for_selector('#go', timeout=15000)   # 关卡介绍卡片
            pg.click('#go')
            pg.wait_for_function('() => window.__gc.started', timeout=5000)
            idle(pg)
            pg.evaluate(HOOK)

        def restart(pg):
            pg.reload()
            pg.wait_for_function('() => window.__gc && window.__gc.game', timeout=30000)
            pg.wait_for_selector('#go', timeout=15000)
            pg.click('#go')
            pg.wait_for_function('() => window.__gc.started', timeout=5000)
            idle(pg)
            pg.evaluate(HOOK)

        HOOK = """() => { const g = window.__gc.game; if (g.__hooked) return; g.__hooked = true; window.__plays = { valid: 0, invalid: 0 };
            const o = g.play.bind(g); g.play = (a, b) => { const ev = o(a, b); if (ev.length && ev[0].kind === 'invalid-swap') window.__plays.invalid++; else if (ev.length) window.__plays.valid++; return ev; }; }"""
        def plays(pg): return pg.evaluate('() => window.__plays')

        def idle(pg, t=120000):
            pg.wait_for_function('() => !window.__gc.busy', timeout=t)
            pg.wait_for_timeout(120)

        def st(pg): return pg.evaluate(STATE_JS)
        def xy(pg, r, c): return pg.evaluate('([r,c]) => window.__gc.view.cellToClient(r,c)', [r, c])

        def swipe(pg, r, c, dr, dc, dist=45):
            p = xy(pg, r, c)
            pg.mouse.move(p['x'], p['y'])
            pg.mouse.down()
            pg.mouse.move(p['x'] + dc * dist, p['y'] + dr * dist, steps=1)
            pg.mouse.up()

        def tap(pg, r, c):
            p = xy(pg, r, c)
            pg.mouse.move(p['x'], p['y'])
            pg.mouse.down()
            pg.mouse.up()

        def meshes_ok(pg, label):
            m = pg.evaluate(MESH_JS)
            check(f'{label}: 所有球都在格子内', not m['bad'], '; '.join(m['bad'][:4]))

        def same_board(a, b): return all(a[k] == b[k] for k in ('cells', 'ice', 'sp', 'star', 'fuse', 'rock'))

        # ================= 1. 边缘向外滑(用户报的 bug) =================
        for lvl in (1, 3, 21, 51, 57):
            pg = new_page()
            load(pg, lvl)
            s0 = st(pg)
            R, C = s0['rows'], s0['cols']
            tried = 0
            for r in range(R):
                for c in range(C):
                    if s0['cells'][r * C + c] < 0: continue
                    for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                        nr, nc = r + dr, c + dc
                        outside = nr < 0 or nc < 0 or nr >= R or nc >= C
                        if not outside: continue
                        swipe(pg, r, c, dr, dc)
                        pg.wait_for_timeout(200)
                        idle(pg)
                        tried += 1
            s1 = st(pg)
            check(f'L{lvl} 边缘外滑 {tried} 次:棋盘不变', same_board(s0, s1))
            check(f'L{lvl} 边缘外滑:步数不扣', s0['moves'] == s1['moves'], f"{s0['moves']}->{s1['moves']}")
            meshes_ok(pg, f'L{lvl} 边缘外滑后')
            pg.context.close()

        # ================= 2. 棋盘内的洞(异形棋盘)=================
        pg = new_page()
        load(pg, 51)  # 心形
        s0 = st(pg)
        R, C = s0['rows'], s0['cols']
        holes = [(i // C, i % C) for i, v in enumerate(s0['cells']) if v == -3]
        tried = 0
        for (hr, hc) in holes[:12]:
            for dr, dc in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                r, c = hr + dr, hc + dc  # 洞旁边的球,向洞里滑
                if 0 <= r < R and 0 <= c < C and s0['cells'][r * C + c] >= 0 and s0['ice'][r * C + c] == 0:
                    swipe(pg, r, c, -dr, -dc)
                    pg.wait_for_timeout(300); idle(pg); tried += 1
        s1 = st(pg)
        check(f'心形棋盘:向洞里滑 {tried} 次不变', same_board(s0, s1) and s0['moves'] == s1['moves'], f'holes={len(holes)}')
        meshes_ok(pg, '洞边滑动后')
        pg.context.close()

        # ================= 3. 冰封球 =================
        pg = new_page()
        load(pg, 51)
        s0 = st(pg)
        R, C = s0['rows'], s0['cols']
        fr = [(i // C, i % C) for i, v in enumerate(s0['ice']) if v > 0]
        check('L51 有冰封球可测', len(fr) > 0, f'frozen={len(fr)}')
        for (r, c) in fr[:6]:
            for dr, dc in ((0, 1), (1, 0)):
                if r + dr < R and c + dc < C:
                    swipe(pg, r, c, dr, dc); pg.wait_for_timeout(250); idle(pg)
        # 从旁边的普通球滑向冰封球
        for (r, c) in fr[:6]:
            for dr, dc in ((0, -1), (-1, 0), (0, 1), (1, 0)):
                nr, nc = r + dr, c + dc
                if 0 <= nr < R and 0 <= nc < C and s0['cells'][nr * C + nc] >= 0 and s0['ice'][nr * C + nc] == 0:
                    swipe(pg, nr, nc, -dr, -dc); pg.wait_for_timeout(250); idle(pg)
        s1 = st(pg)
        check('冰封球:拖动/被换都无效且不扣步', same_board(s0, s1) and s0['moves'] == s1['moves'])
        meshes_ok(pg, '冰封球操作后')
        pg.context.close()

        # ================= 4. 有效 / 无效交换,步数与得分 =================
        pg = new_page()
        load(pg, 1)
        s0 = st(pg)
        R, C = s0['rows'], s0['cols']
        # 通过游戏自带的提示函数拿合法走法
        legal = pg.evaluate("""async () => { const m = await import('/src/core/index.ts'); const g = window.__gc.game;
            const out = [], bad = []; const b = g.board;
            for (let r = 0; r < b.rows; r++) for (let c = 0; c < b.cols; c++) for (const [dr, dc] of [[0,1],[1,0]]) {
              const r2 = r + dr, c2 = c + dc; if (r2 >= b.rows || c2 >= b.cols) continue;
              (m.isValidSwap(b, {r,c}, {r:r2,c:c2}) ? out : bad).push([r,c,r2,c2]); }
            return { out, bad }; }""")
        check('L1 存在合法与非法走法可测', legal['out'] and legal['bad'], f"legal={len(legal['out'])} bad={len(legal['bad'])}")
        # 非法:弹回、不扣步、不变
        for (r, c, r2, c2) in random.Random(3).sample(legal['bad'], min(6, len(legal['bad']))):
            swipe(pg, r, c, r2 - r, c2 - c); pg.wait_for_timeout(400); idle(pg)
        s1 = st(pg)
        check('非法交换 6 次:棋盘不变、不扣步', same_board(s0, s1) and s0['moves'] == s1['moves'], f"{s0['moves']}->{s1['moves']}")
        meshes_ok(pg, '非法交换后')
        # 合法:扣 1 步,得分增加
        r, c, r2, c2 = legal['out'][0]
        swipe(pg, r, c, r2 - r, c2 - c); pg.wait_for_timeout(300); idle(pg)
        s2 = st(pg)
        check('合法交换:执行了 1 次有效走棋', plays(pg)['valid'] == 1, str(plays(pg)))
        check('合法交换:得分增加', s2['score'] > s0['score'], f"{s0['score']}->{s2['score']}")
        meshes_ok(pg, '合法交换连消后')
        pg.context.close()

        # ================= 5. 点选 / 取消 / 重选 / 点相邻 =================
        pg = new_page()
        load(pg, 1)
        s0 = st(pg)
        tap(pg, 2, 2); pg.wait_for_timeout(150)
        tap(pg, 2, 2); pg.wait_for_timeout(150)  # 再点同一个 = 取消
        tap(pg, 0, 0); pg.wait_for_timeout(150)
        tap(pg, 4, 4); pg.wait_for_timeout(150)  # 不相邻 = 改选
        s1 = st(pg)
        check('点选/取消/改选:不改变棋盘与步数', same_board(s0, s1) and s0['moves'] == s1['moves'])
        # 点相邻:走一个非法点击组合
        tap(pg, 4, 4); pg.wait_for_timeout(150)  # 先取消上面留下的选中
        legal = pg.evaluate("""async () => { const m = await import('/src/core/index.ts'); const b = window.__gc.game.board; const out = [];
            for (let r = 0; r < b.rows; r++) for (let c = 0; c < b.cols - 1; c++) if (m.isValidSwap(b,{r,c},{r,c:c+1})) out.push([r,c]); return out; }""")
        if legal:
            r, c = legal[0]
            tap(pg, r, c); pg.wait_for_timeout(150); tap(pg, r, c + 1); pg.wait_for_timeout(300); idle(pg)
            s2 = st(pg)
            check('点选两个相邻球:触发 1 次有效走棋', plays(pg)['valid'] == 1, str(plays(pg)))
        meshes_ok(pg, '点选后')
        pg.context.close()

        # ================= 6. 极短拖动、棋盘外按下、斜向拖动 =================
        pg = new_page()
        load(pg, 1)
        s0 = st(pg)
        p = xy(pg, 2, 2)
        pg.mouse.move(p['x'], p['y']); pg.mouse.down(); pg.mouse.move(p['x'] + 8, p['y'] + 3, steps=2); pg.mouse.up()
        pg.mouse.move(5, 5); pg.mouse.down(); pg.mouse.move(60, 60, steps=3); pg.mouse.up()  # 棋盘外按下
        pg.mouse.move(p['x'], p['y']); pg.mouse.down(); pg.mouse.move(p['x'] + 40, p['y'] + 38, steps=3); pg.mouse.up()  # 斜向:取绝对值大的方向
        pg.wait_for_timeout(500); idle(pg)
        s1 = st(pg)
        check('极短拖动/棋盘外按下:无副作用(斜拖若合法会走一步)', s1['moves'] in (s0['moves'], s0['moves'] - 1))
        meshes_ok(pg, '极短/斜向拖动后')
        pg.context.close()

        # ================= 7. 动画期间狂点(忙碌时输入应被忽略)=================
        pg = new_page()
        load(pg, 1)
        legal = pg.evaluate("""async () => { const m = await import('/src/core/index.ts'); const b = window.__gc.game.board; const out = [];
            for (let r = 0; r < b.rows; r++) for (let c = 0; c < b.cols - 1; c++) if (m.isValidSwap(b,{r,c},{r,c:c+1})) out.push([r,c]); return out; }""")
        s0 = st(pg)
        r, c = legal[0]
        swipe(pg, r, c, 0, 1)
        for k in range(12):  # 动画还没结束就乱滑
            swipe(pg, random.randint(0, 6), random.randint(0, 6), random.choice([-1, 1]), 0)
        idle(pg); pg.wait_for_timeout(300)
        s1 = st(pg)
        check('动画期间乱滑:只执行了 1 次有效走棋', plays(pg)['valid'] == 1, str(plays(pg)))
        meshes_ok(pg, '动画期间乱滑后')
        pg.context.close()

        # ================= 8. 锤子道具 =================
        pg = new_page()
        load(pg, 21)
        pg.evaluate("() => { localStorage.setItem('gemcandy.items', JSON.stringify({hammer: 3, shuffle: 3, hint: 3})); }")
        restart(pg)
        s0 = st(pg)
        keys = pg.evaluate("() => Object.keys(localStorage)")
        btn = pg.locator('#toolHammer')
        check('锤子按钮存在', btn.count() == 1)
        # 点锤子 → 点格子
        btn.click(); pg.wait_for_timeout(200)
        tap(pg, 3, 3); pg.wait_for_timeout(300); idle(pg)
        s1 = st(pg)
        changed = not same_board(s0, s1)
        check('锤子:敲掉一个球(棋盘有变化)', changed, f'localStorage keys={keys}')
        check('锤子:不扣步数', s1['moves'] == s0['moves'], f"{s0['moves']}->{s1['moves']}")
        meshes_ok(pg, '锤子后')
        # 打开锤子再点开关取消
        btn.click(); pg.wait_for_timeout(100); btn.click(); pg.wait_for_timeout(100)
        s2 = st(pg)
        check('锤子开关来回切换:无副作用', same_board(s1, s2))
        pg.context.close()

        # ================= 9. 重排 / 提示 =================
        pg = new_page()
        load(pg, 21)
        pg.evaluate("() => { localStorage.setItem('gemcandy.items', JSON.stringify({hammer: 3, shuffle: 3, hint: 3})); }")
        restart(pg)
        s0 = st(pg)
        pg.locator('#toolHint').click(); pg.wait_for_timeout(500); idle(pg)
        s1 = st(pg)
        check('提示:不改棋盘、不扣步', same_board(s0, s1) and s1['moves'] == s0['moves'])
        pg.locator('#toolShuffle').click(); pg.wait_for_timeout(500); idle(pg)
        s2 = st(pg)
        check('重排:棋盘变了', not same_board(s1, s2))
        check('重排:不扣步', s2['moves'] == s1['moves'])
        meshes_ok(pg, '重排后')
        # 重排后仍有可走的步
        has = pg.evaluate("""async () => { const m = await import('/src/core/index.ts'); return m.hasMoves(window.__gc.game.board); }""")
        check('重排后存在可走步', has)
        pg.context.close()

        # ================= 10. 道具数量为 0 时点击 =================
        pg = new_page()
        load(pg, 21)
        pg.evaluate("() => { localStorage.setItem('gemcandy.items', JSON.stringify({hammer: 0, shuffle: 0, hint: 0})); }")
        restart(pg)
        s0 = st(pg)
        for sel in ('#toolHammer', '#toolShuffle', '#toolHint'):
            pg.locator(sel).click(); pg.wait_for_timeout(300)
        tap(pg, 3, 3); pg.wait_for_timeout(300); idle(pg)
        s1 = st(pg)
        check('道具数量 0:点击不生效', same_board(s0, s1) and s1['moves'] == s0['moves'])
        pg.context.close()

        # ================= 11. 随机对局(模糊测试)覆盖多种关卡 =================
        for lvl in (1, 7, 10, 14, 20, 21, 30, 36, 45, 51, 57, 60):
            pg = new_page()
            load(pg, lvl, seed=lvl * 7 + 1)
            rnd = random.Random(lvl)
            n_moves = 0
            ended = None
            for step in range(18):
                s = st(pg)
                if s['status'] != 'playing': ended = s['status']; break
                legal = pg.evaluate("""async () => { const m = await import('/src/core/index.ts'); const b = window.__gc.game.board; const out = [];
                    for (let r = 0; r < b.rows; r++) for (let c = 0; c < b.cols; c++) for (const [dr, dc] of [[0,1],[1,0]]) {
                      const r2 = r + dr, c2 = c + dc; if (r2 >= b.rows || c2 >= b.cols) continue;
                      if (m.isValidSwap(b, {r,c}, {r:r2,c:c2})) out.push([r,c,dr,dc]); } return out; }""")
                if not legal: ended = 'nomoves'; break
                r, c, dr, dc = rnd.choice(legal)
                if rnd.random() < 0.5: swipe(pg, r, c, dr, dc)
                else: swipe(pg, r + dr, c + dc, -dr, -dc)
                pg.wait_for_timeout(300)
                try: idle(pg, 150000)
                except Exception as e:
                    check(f'L{lvl} 第{step}步动画超时', False, str(e)[:80]); break
                n_moves += 1
            s = st(pg)
            if s['status'] == 'playing':
                m = pg.evaluate(MESH_JS)
                check(f'L{lvl} 随机对局 {n_moves} 步:球位置/颜色一致', not m['bad'], '; '.join(m['bad'][:3]))
            else:
                check(f'L{lvl} 随机对局 {n_moves} 步后结束:{s["status"]}', True)
            pl = plays(pg)
            check(f'L{lvl} 随机对局:全是合法走棋(无 invalid)', pl['invalid'] == 0 and pl['valid'] == n_moves, str(pl) + f' moves={n_moves}')
            check(f'L{lvl} 随机对局:步数/状态合法', s['moves'] >= 0 and s['status'] in ('playing', 'won', 'lost'), str(s['status']))
            pg.screenshot(path=f'/tmp/e2e_L{lvl}.png')
            pg.context.close()

        # ================= 12. 输赢结束后继续操作 =================
        pg = new_page()
        load(pg, 1)
        pg.evaluate("() => { window.__gc.game.movesLeft = 1; }")
        LEGH = """async () => { const m = await import('/src/core/index.ts'); const b = window.__gc.game.board; const out = [];
            for (let r = 0; r < b.rows; r++) for (let c = 0; c < b.cols - 1; c++) if (m.isValidSwap(b,{r,c},{r,c:c+1})) out.push([r,c]); return out; }"""
        for k in range(8):  # 奖励步数可能让游戏继续,一直走到结束
            if st(pg)['status'] != 'playing': break
            lg = pg.evaluate(LEGH)
            if not lg: break
            swipe(pg, lg[0][0], lg[0][1], 0, 1); pg.wait_for_timeout(400); idle(pg, 150000)
            pg.evaluate("() => { const g = window.__gc.game; if (g.movesLeft > 1) g.movesLeft = 1; }")
        pg.wait_for_timeout(1500)
        s = st(pg)
        check('步数耗尽后状态已结算(won/lost)', s['status'] in ('won', 'lost'), f"{s['status']} moves={s['moves']}")
        before = st(pg); v0 = plays(pg)['valid']
        for rr in range(7):  # 只在结果卡片的非按钮位置滑动(按钮会被点中,那是正常的换关)
            for cc in range(7):
                q = xy(pg, rr, cc)
                tag = pg.evaluate('([x,y]) => { const e = document.elementFromPoint(x,y); return e ? e.tagName : "" }', [q['x'], q['y']])
                if tag != 'BUTTON' and tag != 'CANVAS':
                    swipe(pg, rr, cc, 0, 1); pg.wait_for_timeout(100)
        direct = pg.evaluate("() => window.__gc.game.play({r:0,c:0},{r:0,c:1}).length")
        check('结束后直接调用 game.play 返回空', direct == 0, str(direct))
        after = st(pg)
        check('结束后继续滑动:不再触发走棋', plays(pg)['valid'] == v0 and after['moves'] == before['moves'], f"{plays(pg)} {before['moves']}->{after['moves']}")
        pg.screenshot(path='/tmp/e2e_end.png')
        pg.context.close()

        # ================= 13. 不同屏幕尺寸下的点击命中 =================
        for (w, h) in ((320, 568), (390, 844), (768, 1024), (1280, 720)):
            pg = new_page(w, h)
            load(pg, 1)
            s0 = st(pg)
            legal = pg.evaluate("""async () => { const m = await import('/src/core/index.ts'); const b = window.__gc.game.board; const out = [];
                for (let r = 0; r < b.rows; r++) for (let c = 0; c < b.cols - 1; c++) if (m.isValidSwap(b,{r,c},{r,c:c+1})) out.push([r,c]); return out; }""")
            r, c = legal[0]
            swipe(pg, r, c, 0, 1, dist=40); pg.wait_for_timeout(300); idle(pg)
            s1 = st(pg)
            check(f'{w}x{h}:滑动命中正确格子(1 次有效走棋)', plays(pg)['valid'] == 1, str(plays(pg)))
            # 向外滑
            swipe(pg, 0, 0, -1, 0, dist=40); swipe(pg, 0, 0, 0, -1, dist=40); pg.wait_for_timeout(300); idle(pg)
            s2 = st(pg)
            check(f'{w}x{h}:角落向外滑不触发有效走棋', plays(pg)['valid'] == 1, str(plays(pg)))
            meshes_ok(pg, f'{w}x{h}')
            pg.context.close()

        # ================= 14. 反复开始关卡 / 切换 =================
        pg = new_page()
        for lvl in (1, 2, 1, 51, 1):
            load(pg, lvl, seed=lvl + 3)
            s = st(pg)
            check(f'切换到 L{lvl}:状态为 playing 且步数>0', s['status'] == 'playing' and s['moves'] > 0)
        meshes_ok(pg, '反复切换后')
        pg.context.close()

        br.close()

main()
print('\n==== 控制台/页面错误 ====')
uniq = sorted(set(errors))
for e in uniq[:30]: print(' ', e[:200])
check('整个测试期间无 console.error / pageerror', not uniq, f'{len(uniq)} 种')
fails = [r for r in results if not r[1]]
print(f'\n总计 {len(results)} 项,失败 {len(fails)}')
for n, _, d in fails: print('  FAIL', n, d)
sys.exit(1 if fails else 0)
