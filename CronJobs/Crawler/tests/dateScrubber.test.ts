import { describe, expect, it } from 'vitest';
import { scrubDatesAndTimes } from '../src/content/dateScrubber';

describe('dateScrubber', () => {
  it('replaces ISO dates and timestamps with stable placeholders', () => {
    expect(scrubDatesAndTimes('Published 2026-12-18T16:15:19+05:30')).toBe(
      'Published <TIMESTAMP>',
    );
    expect(scrubDatesAndTimes('Date: 2026-12-18')).toBe('Date: <DATE>');
  });

  it('replaces numeric DMY/MDY dates while preserving version numbers', () => {
    expect(scrubDatesAndTimes('Updated 18/12/2026 and 12-18-2026 and 18.12.2026')).toBe(
      'Updated <DATE> and <DATE> and <DATE>',
    );
    expect(scrubDatesAndTimes('Release v1.2.3 is live')).toBe('Release v1.2.3 is live');
  });

  it('replaces named month dates with optional weekdays', () => {
    const a = scrubDatesAndTimes('Friday, Dec 18, 2026 - Breaking News');
    const b = scrubDatesAndTimes('Saturday, Dec 19, 2026 - Breaking News');
    expect(a).toBe('<DATE> - Breaking News');
    expect(a).toBe(b);
    expect(scrubDatesAndTimes('18th December 2026')).toBe('<DATE>');
  });

  it('replaces 12h and 24h clock times with optional timezones', () => {
    expect(scrubDatesAndTimes('Updated at 4:15 PM IST')).toBe('Updated at <TIME>');
    expect(scrubDatesAndTimes('Updated at 16:15:19 UTC')).toBe('Updated at <TIME>');
  });

  it('replaces relative time expressions', () => {
    expect(scrubDatesAndTimes('Posted 5 minutes ago')).toBe('Posted <REL_TIME>');
    expect(scrubDatesAndTimes('Updated 2h ago')).toBe('Updated <REL_TIME>');
    expect(scrubDatesAndTimes('Last seen just now')).toBe('Last seen <REL_TIME>');
  });
});
