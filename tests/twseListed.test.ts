import { describe, expect, it } from 'vitest';
import {
  parseTwseDailyCsv,
  pickNewestList,
  type TwseListedList,
} from '../src/services/prices/quoteHandler';

const CSV =
  '﻿日期,證券代號,證券名稱,成交股數,成交金額,開盤價,最高價,最低價,收盤價,漲跌價差,成交筆數\r\n' +
  '"1151214","2330","台積電","29130867","59784247686","2045.00","2080.00","2030.00","2050.00","40.0000","79980"\r\n' +
  '"1151214","9999","名稱,有逗號","1","1","1.00","1.00","1.00","12.50","0.0000","1"\r\n';

function list(source: TwseListedList['source'], date: string): TwseListedList {
  return { source, date, byCode: new Map([['2330', { Date: date, Code: '2330', ClosingPrice: '1' }]]) };
}

describe('parseTwseDailyCsv', () => {
  it('reads date, code and close by header name', () => {
    const rows = parseTwseDailyCsv(CSV);
    expect(rows.get('2330')).toEqual({ Date: '1151214', Code: '2330', ClosingPrice: '2050.00' });
    expect(rows.get('9999')?.ClosingPrice).toBe('12.50');
  });

  it('returns nothing for an unexpected body', () => {
    expect(parseTwseDailyCsv('<html>busy</html>').size).toBe(0);
  });
});

describe('pickNewestList', () => {
  it('prefers the newer trading date', () => {
    expect(pickNewestList([list('openapi', '1151211'), list('site', '1151214')])?.source).toBe('site');
  });

  it('prefers OpenAPI on a tie and skips empty lists', () => {
    expect(pickNewestList([list('site', '1151214'), list('openapi', '1151214')])?.source).toBe('openapi');
    const empty: TwseListedList = { source: 'site', date: '1151215', byCode: new Map() };
    expect(pickNewestList([list('openapi', '1151211'), empty])?.source).toBe('openapi');
    expect(pickNewestList([])).toBeNull();
  });
});
