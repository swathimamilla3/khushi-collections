import express, { type Request, type Response, Router } from 'express';
import { z } from 'zod';
import type { Config } from '../../config/config.js';
import { AppError, validate } from '../../http/errors.js';
import { bodySizeLimit } from '../../http/middleware.js';
import { currentCustomer, noStore, requireCustomer, signedInCustomer } from '../auth/guards.js';
import { clearSessionCookie, createSession, endAllSessions, endSession, setSessionCookie } from '../auth/session.js';
import { phoneNumber, type PhoneProof } from '../phone/phone.js';
import { clientKey, enforce, HOUR, MINUTE } from '../rate-limit/rate-limit.js';
import { addAddress, listAddresses, removeAddress, updateAddress } from './address.js';
import { customerForPhone, deleteCustomer, publicCustomer, updateProfile } from './customer.service.js';
import { checkOtp, RESEND_SECONDS, sendOtp } from './otp.js';
import { MAX_PHOTO_BYTES, readPhoto, removePhoto, savePhoto } from './photo.js';

const code = z.string().regex(/^[0-9]{6}$/, 'must be 6 digits');
const idToken = z.string().min(1).max(4096);

const unavailable = () => new AppError(503, 'SIGN_IN_UNAVAILABLE', 'Sign-in is unavailable at the moment');

function codes(proof: PhoneProof) {
  if (proof.kind !== 'code') throw unavailable();
  return proof;
}

async function verifyFirebase(proof: PhoneProof, req: Request): Promise<string> {
  if (proof.kind !== 'firebase') throw unavailable();
  await enforce({ key: `firebase-ip:${clientKey(req)}`, max: 60, windowMs: HOUR });
  const data = validate(z.object({ idToken }), req.body);
  const phone = await proof.verify(data.idToken);
  await enforce({ key: `firebase-phone:${phone}`, max: 10, windowMs: HOUR });
  return phone;
}

export function authRoutes(config: Config, proof: PhoneProof): Router {
  const router = Router();
  router.use(noStore);

  router.get('/session', async (req, res) => {
    const current = await currentCustomer(config, req, res);
    res.json({
      customer: current ? publicCustomer(current.customer) : null,
      csrfToken: current?.session.csrfToken ?? null,
    });
  });

  const signIn = async (req: Request, res: Response, phone: string) => {
    const customer = await customerForPhone(phone);
    const before = await currentCustomer(config, req, res);
    if (before) await endSession(before.session._id);
    const { token, session } = await createSession('customer', customer._id);
    setSessionCookie(config, 'customer', res, token, session);
    res.json({ customer: publicCustomer(customer), csrfToken: session.csrfToken });
  };

  router.post('/otp/request', async (req, res) => {
    const adapter = codes(proof);
    const { phone } = validate(z.object({ phone: phoneNumber }), req.body);
    await sendOtp(adapter, 'sign-in', phone, clientKey(req), config.otp.test);
    res.status(202).json({ resendSeconds: RESEND_SECONDS });
  });

  router.post('/otp/verify', async (req, res) => {
    codes(proof);
    const data = validate(z.object({ phone: phoneNumber, code }), req.body);
    await checkOtp('sign-in', data.phone, data.code, clientKey(req));
    await signIn(req, res, data.phone);
  });

  router.post('/firebase', async (req, res) => {
    await enforce({ key: `firebase-auth-ip:${clientKey(req)}`, max: 30, windowMs: 15 * MINUTE });
    await signIn(req, res, await verifyFirebase(proof, req));
  });

  router.post('/sign-out', requireCustomer(config), async (_req, res) => {
    await endSession(signedInCustomer(res).session._id);
    clearSessionCookie(config, 'customer', res);
    res.status(204).end();
  });

  router.post('/sign-out-everywhere', requireCustomer(config), async (_req, res) => {
    await endAllSessions('customer', signedInCustomer(res).customer._id);
    clearSessionCookie(config, 'customer', res);
    res.status(204).end();
  });
  return router;
}

/** Mounted before the general body limit, which is smaller than a photo. */
export function photoRoutes(config: Config): Router {
  const router = Router();
  router.use(noStore, requireCustomer(config));
  router.get('/', async (_req, res) => {
    const { type, data } = await readPhoto(signedInCustomer(res).customer._id);
    res.type(type).send(data);
  });
  router.put(
    '/',
    bodySizeLimit(MAX_PHOTO_BYTES),
    express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: MAX_PHOTO_BYTES }),
    async (req, res) => {
      await savePhoto(signedInCustomer(res).customer._id, req.body);
      res.status(204).end();
    },
  );
  router.delete('/', async (_req, res) => {
    await removePhoto(signedInCustomer(res).customer._id);
    res.status(204).end();
  });
  return router;
}

export function accountRoutes(config: Config, proof: PhoneProof): Router {
  const router = Router();
  router.use(noStore, requireCustomer(config));
  const own = (res: Response) => signedInCustomer(res).customer._id;

  router.put('/profile', async (req, res) => {
    res.json({ customer: await updateProfile(own(res), req.body) });
  });
  router.get('/addresses', async (_req, res) => {
    res.json({ items: await listAddresses(own(res)) });
  });
  router.post('/addresses', async (req, res) => {
    res.status(201).json(await addAddress(own(res), req.body));
  });
  router.put('/addresses/:id', async (req, res) => {
    res.json(await updateAddress(own(res), req.params.id, req.body));
  });
  router.delete('/addresses/:id', async (req, res) => {
    await removeAddress(own(res), req.params.id);
    res.status(204).end();
  });

  router.post('/deletion/otp', async (req, res) => {
    const { customer } = signedInCustomer(res);
    await sendOtp(codes(proof), 'delete-account', customer.phone, clientKey(req));
    res.status(202).json({ resendSeconds: RESEND_SECONDS });
  });
  router.delete('/', async (req, res) => {
    const { customer } = signedInCustomer(res);
    if (proof.kind === 'firebase') {
      if ((await verifyFirebase(proof, req)) !== customer.phone) {
        throw new AppError(403, 'PHONE_NOT_VERIFIED', 'This is not the phone number of your account');
      }
    } else {
      codes(proof);
      const data = validate(z.object({ code }), req.body);
      await checkOtp('delete-account', customer.phone, data.code, clientKey(req));
    }
    await deleteCustomer(customer);
    clearSessionCookie(config, 'customer', res);
    res.status(204).end();
  });
  return router;
}
