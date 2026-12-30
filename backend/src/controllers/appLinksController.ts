import type { Request, RequestHandler, Response } from 'express';
import { notFound } from '../errors';

export interface AppLinksConfig {
  /** Mã ứng dụng, giống nhau trên Android và iOS. */
  appId: string;
  /** Dấu vân tay SHA-256 của khóa ký bản Android. */
  androidCertificates: string[];
  appleTeamId: string | null;
}

const NOT_CONFIGURED = 'Chưa cấu hình liên kết mở app.';

/** Hai tệp để Android và iOS tin rằng app này được mở các đường dẫn /qr/ của tên miền. */
export function appLinks({ appId, androidCertificates, appleTeamId }: AppLinksConfig): { android: RequestHandler; apple: RequestHandler } {
  return {
    android: (_req: Request, res: Response) => {
      if (!androidCertificates.length) throw notFound(NOT_CONFIGURED);
      res.json([{
        relation: ['delegate_permission/common.handle_all_urls'],
        target: { namespace: 'android_app', package_name: appId, sha256_cert_fingerprints: androidCertificates },
      }]);
    },
    apple: (_req: Request, res: Response) => {
      if (!appleTeamId) throw notFound(NOT_CONFIGURED);
      res.json({ applinks: { details: [{ appIDs: [`${appleTeamId}.${appId}`], components: [{ '/': '/qr/*' }] }] } });
    },
  };
}
