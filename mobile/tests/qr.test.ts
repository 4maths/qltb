import { parseQrContent } from '../src/lib/qr';

jest.mock('../src/config', () => ({ QR_DOMAIN: 'qltb.example.vn' }));

const UUID = '3f2a9c1e-1111-4222-8333-444455556666';

describe('Nhận dạng nội dung mã QR', () => {
  test.each([
    `https://qltb.example.vn/qr/${UUID}`, `https://QLTB.example.vn/qr/${UUID.toUpperCase()}`,
    `https://qltb.example.vn/qr/${UUID}/`, `qltb://qr/${UUID}`, ` qltb://qr/${UUID}\n`,
  ])('nhận %j', (content) => expect(parseQrContent(content)).toBe(UUID));

  test.each([
    UUID, `http://qltb.example.vn/qr/${UUID}`, `https://qltbXexample.vn/qr/${UUID}`, `https://xau.vn/qr/${UUID}`,
    `https://qltb.example.vn.xau.vn/qr/${UUID}`, `https://qltb.example.vn/qr/${UUID}?x=1`, 'https://qltb.example.vn/qr/abc',
    'https://qltb.example.vn/qr/3f2a9c1e-1111-1222-8333-444455556666', `qltb://admin/${UUID}`, '',
  ])('từ chối %j', (content) => expect(parseQrContent(content)).toBeNull());

  test('tên miền mặc định "qltb"', () => {
    jest.isolateModules(() => {
      jest.unmock('../src/config');
      const { parseQrContent: parse } = require('../src/lib/qr') as typeof import('../src/lib/qr');
      expect(parse(`https://qltb/qr/${UUID}`)).toBe(UUID);
      expect(parse(`https://qltb.example.vn/qr/${UUID}`)).toBeNull();
    });
  });
});
