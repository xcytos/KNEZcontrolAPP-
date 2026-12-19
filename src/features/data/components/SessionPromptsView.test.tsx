import { describe, test, expect, vi, beforeEach, beforeAll } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { SessionPromptsView } from './SessionPromptsView';

/**
 * P-068: stat-dot jumps beyond the timeline.
 *
 * The sidebar dots used to FORCE the timeline view. In the prompts view a
 * dot now switches to the Prompts tab and scrolls to the exact row the host
 * resolved (matched by data-prompt-id — order-independent), while dots for
 * types this view cannot represent leave the view alone (the GLOBAL detail
 * sidebar already shows the target).
 *
 * NOTE: no findBy/waitFor here — the shared setup stubs MutationObserver in
 * a form testing-library's waitFor cannot construct (see tests/setup.ts).
 * The jump also lands one rAF AFTER the data commit, so `flush` polls.
 */

const fixture = vi.hoisted(() => ({
  prompts: [
    {
      prompt_id: 'p-1',
      prompt_number: 1,
      raw_text: 'first raw text',
      created_at: '2026-01-01T00:00:00Z',
      type_class: 'BUG',
      status: 'RAW_STORED',
    },
    {
      prompt_id: 'p-2',
      prompt_number: 2,
      raw_text: 'second raw text',
      created_at: '2026-01-02T00:00:00Z',
      type_class: 'BUG',
      status: 'RAW_STORED',
    },
  ],
  cycles: [],
  tickets: [],
  state: null,
}));

vi.mock('../../../services/data/TaqwinDataService', () => ({
  taqwinDataService: {
    getSessionPromptData: vi.fn(() => Promise.resolve(fixture)),
  },
}));

// jsdom has no scrollIntoView — spy on it and capture the target row
const scrollSpy = vi.fn();
beforeAll(() => {
  Element.prototype.scrollIntoView = scrollSpy as unknown as typeof Element.prototype.scrollIntoView;
});

beforeEach(() => {
  scrollSpy.mockClear();
});

/** Drive timers forward inside act until `until` holds (max ~2s). */
const flush = async (until?: () => boolean) => {
  for (let i = 0; i < 80; i++) {
    await act(async () => {
      await new Promise(r => setTimeout(r, 25));
    });
    if (until?.()) return;
  }
};

describe('SessionPromptsView stat-dot jump', () => {
  test('a prompts dot switches to the Prompts tab and scrolls the exact row', async () => {
    render(
      <SessionPromptsView
        sessionId="s-jump"
        jumpTo={{ type: 'prompts', index: 1, promptId: 'p-2', nonce: 1 }}
      />,
    );
    await flush(() => scrollSpy.mock.calls.length > 0);
    // the effect flipped the default Cycles tab to Prompts
    expect(screen.getByText('second raw text')).toBeTruthy();
    expect(scrollSpy).toHaveBeenCalled();
    const target = scrollSpy.mock.instances[0] as HTMLElement;
    expect(target.getAttribute('data-prompt-id')).toBe('p-2');
  });

  test('a non-prompt dot leaves this view alone (sidebar shows the target)', async () => {
    render(
      <SessionPromptsView
        sessionId="s-other"
        jumpTo={{ type: 'checkpoints', index: 0, nonce: 2 }}
      />,
    );
    await flush(() => screen.queryByText('Session State') !== null);
    // still on the default Cycles tab — no prompt rows, no scroll
    expect(screen.getByText('Session State')).toBeTruthy();
    expect(screen.queryByText('first raw text')).toBeNull();
    expect(scrollSpy).not.toHaveBeenCalled();
  });

  test('renders the default Cycles tab without a jump', async () => {
    render(<SessionPromptsView sessionId="s-plain" />);
    await flush(() => screen.queryByText('Session State') !== null);
    expect(screen.getByText('Session State')).toBeTruthy();
    expect(screen.queryByText('first raw text')).toBeNull();
    expect(scrollSpy).not.toHaveBeenCalled();
  });
});
