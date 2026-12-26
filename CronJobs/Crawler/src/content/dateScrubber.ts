const WEEKDAY_PREFIX =
  '(?:(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Mon|Tue|Wed|Thu|Fri|Sat|Sun),?\\s+)?';

const MONTH_NAME =
  '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';

const TIMEZONE_SUFFIX =
  '(?:\\s+(?:UTC|GMT|IST|EST|EDT|CST|CDT|MST|MDT|PST|PDT|BST|CET|CEST))?';

const ISO_TIMESTAMP_PATTERN =
  /\b\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2}|\s+(?:UTC|GMT|IST|EST|EDT|CST|CDT|MST|MDT|PST|PDT|BST|CET|CEST))?\b/gi;

const NAMED_MONTH_FIRST_PATTERN = new RegExp(
  `${WEEKDAY_PREFIX}\\b${MONTH_NAME}\\.?\\s+(?:0?[1-9]|[12]\\d|3[01])(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?\\b`,
  'gi',
);

const NAMED_DAY_FIRST_PATTERN = new RegExp(
  `${WEEKDAY_PREFIX}\\b(?:0?[1-9]|[12]\\d|3[01])(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_NAME}\\.?(?:,?\\s+\\d{4})?\\b`,
  'gi',
);

const ISO_DATE_PATTERN = /\b\d{4}[/-](?:0?[1-9]|1[0-2])[/-](?:0?[1-9]|[12]\d|3[01])\b/g;

const SLASH_OR_DASH_DATE_PATTERN =
  /\b(?:(?:0?[1-9]|[12]\d|3[01])[/-](?:0?[1-9]|1[0-2])|(?:0?[1-9]|1[0-2])[/-](?:0?[1-9]|[12]\d|3[01]))[/-](?:\d{4}|\d{2})\b/g;

const DOT_DATE_PATTERN =
  /\b(?:(?:0?[1-9]|[12]\d|3[01])\.(?:0?[1-9]|1[0-2])|(?:0?[1-9]|1[0-2])\.(?:0?[1-9]|[12]\d|3[01]))\.\d{4}\b/g;

const CLOCK_12H_PATTERN = new RegExp(
  `\\b(?:1[0-2]|0?[1-9]):[0-5]\\d(?::[0-5]\\d)?\\s*(?:[AP]\\.?M\\.?)${TIMEZONE_SUFFIX}(?=\\b|\\s|$|[^\\w])`,
  'gi',
);

const CLOCK_24H_PATTERN = new RegExp(
  `\\b(?:[01]?\\d|2[0-3]):[0-5]\\d(?::[0-5]\\d)?(?:\\s+hrs?)?${TIMEZONE_SUFFIX}\\b`,
  'gi',
);

const RELATIVE_TIME_PATTERN =
  /\b(?:just\s+now|a\s+(?:few\s+)?(?:seconds?|minutes?|hours?|days?)\s+ago|\d+\s+(?:sec(?:ond)?s?|min(?:ute)?s?|hrs?|hours?|days?|weeks?|months?|years?)\s+ago|\d+[smhdw]\s+ago)\b/gi;

/**
 * Replaces common date, clock time, and relative time expressions with stable
 * placeholders so routine timestamp ticks do not register as page changes.
 */
export function scrubDatesAndTimes(text: string): string {
  return text
    .replace(ISO_TIMESTAMP_PATTERN, '<TIMESTAMP>')
    .replace(NAMED_MONTH_FIRST_PATTERN, '<DATE>')
    .replace(NAMED_DAY_FIRST_PATTERN, '<DATE>')
    .replace(ISO_DATE_PATTERN, '<DATE>')
    .replace(SLASH_OR_DASH_DATE_PATTERN, '<DATE>')
    .replace(DOT_DATE_PATTERN, '<DATE>')
    .replace(CLOCK_12H_PATTERN, '<TIME>')
    .replace(CLOCK_24H_PATTERN, '<TIME>')
    .replace(RELATIVE_TIME_PATTERN, '<REL_TIME>');
}
