import { BlockList, isIPv4, isIPv6 } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Express } from 'express';
import type { AppEnvConfig } from './env.config';

export function normalizeSocketAddress(rawIp: string): string {
  const trimmed = rawIp.trim();
  if (trimmed.toLowerCase().startsWith('::ffff:')) {
    const mappedV4 = trimmed.slice(7);
    if (isIPv4(mappedV4)) {
      return mappedV4;
    }
  }
  return trimmed;
}

export function buildTrustedProxyPredicate(
  cidrs: string[],
): (ip: string) => boolean {
  const blockList = new BlockList();

  for (const entry of cidrs) {
    const slashIndex = entry.indexOf('/');
    if (slashIndex === -1) {
      const family = isIPv6(entry) ? 'ipv6' : 'ipv4';
      blockList.addAddress(entry, family);
    } else {
      const address = entry.slice(0, slashIndex);
      const prefix = Number(entry.slice(slashIndex + 1));
      const family = isIPv6(address) ? 'ipv6' : 'ipv4';
      blockList.addSubnet(address, prefix, family);
    }
  }

  return (rawIp: string): boolean => {
    const normalized = normalizeSocketAddress(rawIp);
    if (isIPv4(normalized)) {
      return blockList.check(normalized, 'ipv4');
    }
    if (isIPv6(normalized)) {
      return blockList.check(normalized, 'ipv6');
    }
    return false;
  };
}

export function configureExpressProxyTrust(
  app: INestApplication,
  configService: ConfigService<AppEnvConfig, true>,
  overrides?: { trustProxyHops?: number; trustProxyCidrs?: string[] },
): void {
  const trustProxyHops =
    overrides?.trustProxyHops ??
    configService.get('TRUST_PROXY_HOPS', { infer: true }) ??
    0;
  const trustProxyCidrs =
    overrides?.trustProxyCidrs ??
    configService.get('TRUST_PROXY_CIDRS', {
      infer: true,
    }) ??
    [];

  const httpAdapter = app.getHttpAdapter();
  const instance = httpAdapter.getInstance() as Partial<Express> & {
    set?: (setting: string, val: unknown) => unknown;
  };

  if (typeof instance.disable === 'function') {
    instance.disable('x-powered-by');
  }

  if (typeof instance.set !== 'function') {
    return;
  }

  // Never call app.set('trust proxy', true); trust either explicit CIDRs,
  // a bounded hop count, or disable proxy trust completely (default: 0 / false).
  if (trustProxyCidrs.length > 0) {
    instance.set('trust proxy', buildTrustedProxyPredicate(trustProxyCidrs));
  } else if (trustProxyHops > 0) {
    instance.set('trust proxy', trustProxyHops);
  } else {
    instance.set('trust proxy', false);
  }
}
