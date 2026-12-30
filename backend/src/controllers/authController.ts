import type { RequestHandler } from 'express';
import type { AuthService } from '../services/authService';
import { parse } from '../validation/common';
import { loginSchema, phoneLoginSchema } from '../validation/schemas';

export class AuthController {
  constructor(private readonly auth: AuthService) {}

  login: RequestHandler = async (req, res) => {
    const { username, password } = parse(loginSchema, req.body);
    res.json(await this.auth.loginAdmin(username, password));
  };

  phoneLogin: RequestHandler = async (req, res) => {
    const { phone } = parse(phoneLoginSchema, req.body);
    res.json(await this.auth.loginByPhone(phone));
  };
}
