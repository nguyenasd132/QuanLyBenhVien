import type { Locator, Page } from '@playwright/test';

export interface HudState {
  stage: string;
  role: string;
  roleBg: string;
  action: string;
  step?: string;
}

const DEFAULT_HUD: HudState = {
  stage: 'Quy trình Khám chữa bệnh 4 Giai đoạn',
  role: 'Hệ thống',
  roleBg: '#0284c7',
  action: 'Khởi động phiên trình diễn...',
  step: ''
};

/**
 * Helper tạo hiệu ứng trình diễn mượt mà (con trỏ chuột di chuyển, viền spotlight,
 * gõ chữ tự nhiên, phụ đề tiếng Việt & điểm dừng đọc kết quả) khi chạy PW_VIDEO=1 hoặc PW_VISUAL=1.
 * Ở chế độ test nhanh mặc định, mọi thao tác chạy tức thì không thêm độ trễ.
 */
export function createDemoPresenter(page: Page) {
  const isDemo = process.env.PW_VIDEO === '1' || process.env.PW_VISUAL === '1';
  let currentHud: HudState = { ...DEFAULT_HUD };
  let cursorPos = { x: 960, y: 540 };
  let loadHookAttached = false;

  async function syncOverlayToPage() {
    if (!isDemo) return;
    try {
      await page.evaluate(
        ({ hud, pos }: { hud: HudState; pos: { x: number; y: number } }) => {
          const w = window as unknown as Record<string, unknown>;
          const hostId = '__antam_demo_presenter_host__';
          let host = document.getElementById(hostId);
          let shadow = w.__antamDemoShadow as ShadowRoot | undefined;

          if (!host || !shadow) {
            if (host) host.remove();
            host = document.createElement('div');
            host.id = hostId;
            host.style.cssText =
              'position:fixed;inset:0;pointer-events:none;z-index:2147483647;margin:0;padding:0;';
            shadow = host.attachShadow({ mode: 'closed' });
            w.__antamDemoShadow = shadow;

            shadow.innerHTML = `
              <style>
                * { box-sizing: border-box; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; }
                .hud {
                  position: fixed;
                  bottom: 18px;
                  left: 50%;
                  transform: translateX(-50%);
                  min-width: 540px;
                  max-width: min(860px, 92vw);
                  background: rgba(15, 23, 42, 0.92);
                  color: #f8fafc;
                  border: 1px solid rgba(148, 163, 184, 0.35);
                  border-radius: 16px;
                  padding: 12px 20px;
                  box-shadow: 0 18px 40px rgba(2, 6, 23, 0.45);
                  backdrop-filter: blur(10px);
                  display: flex;
                  align-items: center;
                  gap: 14px;
                }
                .role {
                  padding: 5px 12px;
                  border-radius: 999px;
                  font-size: 12px;
                  font-weight: 700;
                  letter-spacing: 0.02em;
                  color: #fff;
                  white-space: nowrap;
                  flex-shrink: 0;
                }
                .body { display: flex; flex-direction: column; gap: 3px; flex: 1; min-width: 0; }
                .top { display: flex; justify-content: space-between; align-items: center; gap: 12px; font-size: 12px; color: #94a3b8; font-weight: 600; }
                .action { font-size: 15px; font-weight: 600; color: #ffffff; line-height: 1.35; }
                .spotlight {
                  position: fixed;
                  border: 3px solid #f59e0b;
                  background: rgba(245, 158, 11, 0.12);
                  border-radius: 10px;
                  box-shadow: 0 0 0 6px rgba(245, 158, 11, 0.22);
                  opacity: 0;
                  transition: left 220ms ease, top 220ms ease, width 220ms ease, height 220ms ease, opacity 180ms ease;
                }
                .cursor {
                  position: fixed;
                  width: 24px;
                  height: 24px;
                  margin-left: -4px;
                  margin-top: -3px;
                  transition: left 360ms cubic-bezier(0.22, 1, 0.36, 1), top 360ms cubic-bezier(0.22, 1, 0.36, 1);
                  filter: drop-shadow(0 3px 6px rgba(0, 0, 0, 0.45));
                }
                .ripple {
                  position: fixed;
                  width: 14px;
                  height: 14px;
                  margin-left: -7px;
                  margin-top: -7px;
                  border-radius: 999px;
                  border: 3px solid #f59e0b;
                  opacity: 0;
                  pointer-events: none;
                }
                @keyframes demoRipple {
                  0% { transform: scale(0.6); opacity: 0.95; }
                  100% { transform: scale(3.2); opacity: 0; }
                }
                .ripple.active {
                  animation: demoRipple 520ms ease-out forwards;
                }
              </style>
              <div class="spotlight" id="spotlight"></div>
              <div class="ripple" id="ripple"></div>
              <div class="cursor" id="cursor">
                <svg viewBox="0 0 24 24" width="24" height="24" fill="none">
                  <path d="M4 2L20 12.5L12.5 14.5L9.5 21.5L4 2Z" fill="#f59e0b" stroke="#0f172a" stroke-width="1.8" stroke-linejoin="round"/>
                </svg>
              </div>
              <div class="hud" id="hud">
                <span class="role" id="hud-role"></span>
                <div class="body">
                  <div class="top">
                    <span id="hud-stage"></span>
                    <span id="hud-step"></span>
                  </div>
                  <div class="action" id="hud-action"></div>
                </div>
              </div>
            `;

            document.documentElement.appendChild(host);
          }

          const roleEl = shadow.getElementById('hud-role');
          const stageEl = shadow.getElementById('hud-stage');
          const stepEl = shadow.getElementById('hud-step');
          const actionEl = shadow.getElementById('hud-action');
          const cursorEl = shadow.getElementById('cursor') as HTMLElement | null;

          if (roleEl) {
            roleEl.textContent = hud.role;
            roleEl.style.background = hud.roleBg;
          }
          if (stageEl) stageEl.textContent = hud.stage;
          if (stepEl) stepEl.textContent = hud.step || '';
          if (actionEl) actionEl.textContent = hud.action;
          if (cursorEl) {
            cursorEl.style.left = `${pos.x}px`;
            cursorEl.style.top = `${pos.y}px`;
          }
        },
        { hud: currentHud, pos: cursorPos }
      );
    } catch {
      // ignore during rapid redirects / about:blank transitions
    }
  }

  async function init() {
    if (!isDemo) return;
    if (!loadHookAttached) {
      loadHookAttached = true;
      page.on('load', () => {
        void syncOverlayToPage();
      });
    }
    await syncOverlayToPage();
  }

  async function setHud(partial: Partial<HudState>, holdMs = 0) {
    currentHud = { ...currentHud, ...partial };
    if (!isDemo) return;
    await syncOverlayToPage();
    if (holdMs > 0) await page.waitForTimeout(holdMs);
  }

  async function focusTarget(locator: Locator, caption?: string): Promise<void> {
    if (!isDemo) return;
    if (caption) {
      await setHud({ action: caption });
    }
    try {
      await locator.evaluate((el) => {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      });
      await page.waitForTimeout(260);
      const box = await locator.boundingBox();
      if (box) {
        cursorPos = {
          x: Math.round(box.x + box.width / 2),
          y: Math.round(box.y + box.height / 2)
        };
        await syncOverlayToPage();
        await page.evaluate(
          ({ rect, pos }) => {
            const shadow = (window as unknown as Record<string, ShadowRoot>).__antamDemoShadow;
            if (!shadow) return;
            const spot = shadow.getElementById('spotlight') as HTMLElement | null;
            const cursor = shadow.getElementById('cursor') as HTMLElement | null;
            if (spot) {
              spot.style.left = `${Math.max(0, rect.x - 4)}px`;
              spot.style.top = `${Math.max(0, rect.y - 4)}px`;
              spot.style.width = `${rect.width + 8}px`;
              spot.style.height = `${rect.height + 8}px`;
              spot.style.opacity = '1';
            }
            if (cursor) {
              cursor.style.left = `${pos.x}px`;
              cursor.style.top = `${pos.y}px`;
            }
          },
          { rect: box, pos: cursorPos }
        );
        await page.waitForTimeout(380);
      }
    } catch {
      // ignore if element re-rendered
    }
  }

  async function triggerClickRipple() {
    if (!isDemo) return;
    try {
      await page.evaluate((pos) => {
        const shadow = (window as unknown as Record<string, ShadowRoot>).__antamDemoShadow;
        if (!shadow) return;
        const ripple = shadow.getElementById('ripple') as HTMLElement | null;
        if (!ripple) return;
        ripple.style.left = `${pos.x}px`;
        ripple.style.top = `${pos.y}px`;
        ripple.classList.remove('active');
        void ripple.offsetWidth;
        ripple.classList.add('active');
      }, cursorPos);
    } catch {
      // ignore
    }
  }

  async function clearSpotlight() {
    if (!isDemo) return;
    try {
      await page.evaluate(() => {
        const shadow = (window as unknown as Record<string, ShadowRoot>).__antamDemoShadow;
        const spot = shadow?.getElementById('spotlight') as HTMLElement | null;
        if (spot) spot.style.opacity = '0';
      });
    } catch {
      // ignore
    }
  }

  async function click(locator: Locator, caption?: string, holdAfterMs = 250) {
    if (!isDemo) {
      await locator.click();
      return;
    }
    await focusTarget(locator, caption);
    await triggerClickRipple();
    await locator.click();
    await clearSpotlight();
    if (holdAfterMs > 0) await page.waitForTimeout(holdAfterMs);
  }

  async function check(locator: Locator, caption?: string, holdAfterMs = 250) {
    if (!isDemo) {
      await locator.check();
      return;
    }
    await focusTarget(locator, caption);
    await triggerClickRipple();
    await locator.check();
    await clearSpotlight();
    if (holdAfterMs > 0) await page.waitForTimeout(holdAfterMs);
  }

  async function type(locator: Locator, value: string, caption?: string) {
    if (!isDemo) {
      await locator.fill(value);
      return;
    }
    await focusTarget(locator, caption);
    await triggerClickRipple();
    await locator.click();
    await locator.fill('');
    const charDelay = value.length > 24 ? 18 : 42;
    await locator.pressSequentially(value, { delay: charDelay });
    await clearSpotlight();
    await page.waitForTimeout(260);
  }

  async function select(locator: Locator, value: string, caption?: string, holdAfterMs = 350) {
    if (!isDemo) {
      await locator.selectOption(value);
      return;
    }
    await focusTarget(locator, caption);
    await locator.selectOption(value);
    await clearSpotlight();
    if (holdAfterMs > 0) await page.waitForTimeout(holdAfterMs);
  }

  async function pause(ms: number, caption?: string) {
    if (!isDemo) return;
    if (caption) await setHud({ action: caption });
    await syncOverlayToPage();
    await page.waitForTimeout(ms);
  }

  async function goto(url: string, caption?: string) {
    if (caption && isDemo) {
      await setHud({ action: caption });
    }
    await page.goto(url);
    await syncOverlayToPage();
    if (isDemo) await page.waitForTimeout(450);
  }

  return {
    isDemo,
    init,
    setHud,
    click,
    check,
    type,
    select,
    pause,
    goto,
    syncOverlayToPage
  };
}
