import { mountBackdrop } from './backdrop';
import './player.css';
import './trial-exposed.css';

/**
 * 試作：「位置がバレている」の画面（claude/urafess-state-screens.md の表の8）。
 * 本人が 11/26 に絵で選んだ形（画面の縁が黄と黒の縞・点滅なし）を、本物のスマホの明るさで見るための絵。
 * ゲームとはつながっていない：地図は後ろの地図、自分の点は画面の真ん中、時間は止まっている。
 * 札の言葉「バレている EXPOSED」・三角・点の色は Claude の仮。押すと、ふつうの状態と見比べられる。
 */
export function mount(root: HTMLElement): void {
  mountBackdrop();
  const el = document.createElement('main');
  el.className = 'trial-exposed is-on';
  el.innerHTML = `
    <div class="tx-edge" aria-hidden="true"></div>
    <div class="tx-tag"><svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 8 L96 90 L4 90 Z" fill="none" stroke="currentColor" stroke-width="10" stroke-linejoin="round"/><rect x="45" y="36" width="10" height="30" fill="currentColor"/><rect x="45" y="72" width="10" height="10" fill="currentColor"/></svg><b>バレている</b><span>EXPOSED</span></div>
    <div class="tx-me" aria-hidden="true"><i></i></div>
    <div class="tx-time">3:42</div>
    <button type="button" class="tx-flip">押すと ふつう ⇄ バレている</button>
  `;
  el.querySelector('.tx-flip')!.addEventListener('click', () => el.classList.toggle('is-on'));
  root.replaceChildren(el);
}
