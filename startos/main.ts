import { utils } from '@start9labs/start-sdk'
import { createHash, randomBytes } from 'node:crypto'
import { rename, rm, writeFile } from 'fs/promises'
import { Agent, IncomingHttpHeaders, request } from 'node:http'
import { moneroConfFile } from './fileModels/monero.conf'
import { walletRpcConfFile } from './fileModels/monero-wallet-rpc.conf'
import { storeJson } from './fileModels/store.json'
import { i18n } from './i18n'
import { socksHostId, socksPort } from 'tor-startos/startos/utils'
import { sdk } from './sdk'
import { serveUnrestrictedRpc } from './unrestrictedRpc'
import {
  p2pOnionPort,
  p2pPort,
  peerHostId,
  peerInterfaceId,
  rpcLoginFileName,
  rpcPort,
  rpcRestrictedPort,
  rpcUnrestrictedLoginFileName,
  rpcUnrestrictedPort,
  rpcVolumeId,
  walletRpcPort,
} from './utils'

type RpcCreds = { username: string; password: string }

/**
 * monerod's RPC servers use HTTP Digest authentication when --rpc-login is
 * set. Both the unrestricted and restricted RPC ports share the same auth
 * config, so the in-container sync-progress health check needs to speak
 * Digest too. This is a minimal RFC 7616 client: one initial request, parse
 * the 401 challenge, then a second request with the computed response, both
 * on one socket because monerod only honours a nonce on the connection that
 * issued it.
 */
async function digestFetch(
  url: string,
  method: string,
  body: string,
  contentType: string,
  creds: RpcCreds | null,
): Promise<{ status: number; body: string }> {
  const agent = new Agent({ keepAlive: true, maxSockets: 1 })
  const send = (authorization?: string) =>
    new Promise<{ status: number; headers: IncomingHttpHeaders; body: string }>(
      (resolve, reject) => {
        const req = request(
          url,
          {
            method,
            agent,
            headers: {
              'Content-Type': contentType,
              'Content-Length': Buffer.byteLength(body),
              ...(authorization ? { Authorization: authorization } : {}),
            },
          },
          (res) => {
            const chunks: Buffer[] = []
            res.on('data', (c: Buffer) => chunks.push(c))
            res.on('end', () =>
              resolve({
                status: res.statusCode ?? 0,
                headers: res.headers,
                body: Buffer.concat(chunks).toString(),
              }),
            )
            res.on('error', reject)
          },
        )
        req.on('error', reject)
        req.end(body)
      },
    )

  try {
    const res = await send()
    if (res.status !== 401 || !creds) return res

    const challenge = parseDigestChallenge(
      res.headers['www-authenticate'] ?? null,
    )
    if (!challenge?.realm || !challenge.nonce) return res

    const uri = new URL(url).pathname || '/'
    const qop = challenge.qop?.split(',')[0]?.trim() || 'auth'
    const nc = '00000001'
    const cnonce = randomBytes(8).toString('hex')
    const md5 = (s: string) => createHash('md5').update(s).digest('hex')
    const ha1 = md5(`${creds.username}:${challenge.realm}:${creds.password}`)
    const ha2 = md5(`${method}:${uri}`)
    const response = md5(
      `${ha1}:${challenge.nonce}:${nc}:${cnonce}:${qop}:${ha2}`,
    )

    const parts = [
      `username="${creds.username}"`,
      `realm="${challenge.realm}"`,
      `nonce="${challenge.nonce}"`,
      `uri="${uri}"`,
      `qop=${qop}`,
      `nc=${nc}`,
      `cnonce="${cnonce}"`,
      `response="${response}"`,
      // monerod offers both MD5 and MD5-sess challenges; ha1 above is plain MD5.
      'algorithm=MD5',
    ]
    if (challenge.opaque) parts.push(`opaque="${challenge.opaque}"`)

    return await send(`Digest ${parts.join(', ')}`)
  } finally {
    agent.destroy()
  }
}

function parseDigestChallenge(
  header: string | null,
): Record<string, string> | null {
  if (!header) return null
  const m = header.match(/^\s*Digest\s+(.+)$/i)
  if (!m) return null
  const out: Record<string, string> = {}
  // key=value, with values either quoted or token form
  for (const [, k, q, t] of m[1].matchAll(
    /(\w+)\s*=\s*(?:"([^"]*)"|([^,\s]+))/g,
  )) {
    out[k] = q ?? t
  }
  return out
}

export const main = sdk.setupMain(async ({ effects }) => {
  /**
   * ======================== Setup ========================
   */
  console.info(i18n('Starting Monero!'))

  // Watch monero.conf / wallet conf so the daemons restart when either
  // changes. The form-shape values pulled out here drive auth and CLI args
  // below; restarts are automatic because const() tracks them as deps.
  const monConf = await moneroConfFile.read().const(effects)
  await walletRpcConfFile.read().const(effects)

  // Daemon RPC credentials — used to talk to monerod from the in-container
  // sync-progress health check via HTTP Digest. Null when creds are off.
  const rpcCreds: RpcCreds | null = (() => {
    const c = monConf?.['rpc-credentials']
    if (c?.selection !== 'enabled') return null
    const username = c.value?.username
    const password = c.value?.password
    if (!username || !password) return null
    return { username, password }
  })()

  const rpcLoginPath = `/media/startos/volumes/${rpcVolumeId}/${rpcLoginFileName}`
  if (rpcCreds) {
    await writeFile(
      `${rpcLoginPath}.tmp`,
      `${rpcCreds.username}:${rpcCreds.password}`,
      { mode: 0o600 },
    )
    await rename(`${rpcLoginPath}.tmp`, rpcLoginPath)
  } else {
    await rm(rpcLoginPath, { force: true })
  }

  const unrestrictedLoginPath = `/media/startos/volumes/${rpcVolumeId}/${rpcUnrestrictedLoginFileName}`
  const unrestrictedRpcLogin = (await storeJson
    .read((s) => s.unrestrictedRpcLogin)
    .const(effects))!
  // monerod enforces its own login while daemon RPC credentials are on; otherwise the gate does.
  const gateLogin: RpcCreds | null = rpcCreds
    ? null
    : (() => {
        const colon = unrestrictedRpcLogin.indexOf(':')
        return {
          username: unrestrictedRpcLogin.slice(0, colon),
          password: unrestrictedRpcLogin.slice(colon + 1),
        }
      })()
  const unrestrictedLogin = rpcCreds ?? gateLogin!
  await writeFile(
    `${unrestrictedLoginPath}.tmp`,
    `${unrestrictedLogin.username}:${unrestrictedLogin.password}`,
    { mode: 0o600 },
  )
  await rename(`${unrestrictedLoginPath}.tmp`, unrestrictedLoginPath)

  // Anonymity intents live in store.json and drive the Tor CLI args below.
  // init seeds store.json, so the read is guaranteed non-null here.
  const store = (await storeJson
    .read(({ dbSalvage, resync, ...anonymity }) => anonymity)
    .const(effects))!
  const anyTorUse =
    store.outboundProxy === 'tor' || store.torOutbound || store.torInbound

  // `<osIp>:<port>`: monerod's proxy flags take an IP, and the bridge hostname
  // flips with tor's presence while the fallback port never does, so tor churn
  // never restarts monerod. A dead address is just connection-refused.
  const torSocksPort = await utils.Watchable.combine(
    effects,
    [
      sdk.host.getBridgeAddress(effects, {
        packageId: 'tor',
        hostId: socksHostId,
        internalPort: socksPort,
        fallbackPort: socksPort,
      }),
    ],
    ([address]) => new URL(`socks5://${address}`).port,
  ).const()
  const torSocks = `${await sdk.getOsIp(effects)}:${torSocksPort}`

  // Peer interface reachability — restarts monerod if either value changes.
  //   onionAddress: own onion host:port (from the Tor plugin), needed for
  //     --anonymous-inbound
  //   hasPublicIpv4: whether a public IPv4 is published, gating clearnet
  //     inbound (without one, monerod can only make outbound clearnet conns)
  const { onionAddress: peerOnionAddress, hasPublicIpv4 } = await sdk.host
    .getOwn(effects, peerHostId, (host) => {
      const iface =
        host &&
        Object.values(host.bindings)
          .flatMap((b) => Object.values(b.interfaces))
          .find((i) => i.id === peerInterfaceId)
      const pub = iface?.addressInfo?.public
      const onion = pub?.filter({ pluginId: 'tor' }).hostnames[0]
      return {
        onionAddress: onion ? `${onion.hostname}:${onion.port ?? p2pPort}` : '',
        hasPublicIpv4:
          (pub?.filter({ kind: 'ipv4' }).hostnames.length ?? 0) > 0,
      }
    })
    .const()

  // Track Tor install/run state for the health check display (no restart)
  let torInstalled = false
  let torRunning = false
  sdk.getStatus(effects, { packageId: 'tor' }).onChange((status) => {
    torInstalled = status !== null
    torRunning = status?.desired.main === 'running'
    return { cancel: false }
  })

  // monerod requires --tx-proxy for the tor zone whenever --anonymous-inbound
  // is configured for tor (otherwise the daemon errors at startup), so any
  // active inbound implies tx-proxy must be set too. A .onion on the Peer
  // interface only exists once Tor is installed, so peerOnionAddress is the
  // implicit "Tor present" gate for inbound.
  const inboundReady = !!(store.torInbound && peerOnionAddress)
  const txProxyActive = store.torOutbound || inboundReady

  const anonymityArgs: string[] = []
  if (store.outboundProxy === 'tor') {
    anonymityArgs.push('--proxy', torSocks)
  }
  if (txProxyActive) {
    const txProxy =
      `tor,${torSocks},${store.torMaxOutboundConns ?? 16}` +
      (store.torDandelionNoise === false ? ',disable_noise' : '')
    anonymityArgs.push('--tx-proxy', txProxy)
  }
  // Tor forwards the Peer onion here over the bridge (init/onionTarget.ts).
  if (inboundReady) {
    anonymityArgs.push(
      '--anonymous-inbound',
      `${peerOnionAddress},0.0.0.0:${p2pOnionPort},${store.torMaxInboundConns ?? 16}`,
    )
  }
  if (store.padTransactions) {
    anonymityArgs.push('--pad-transactions')
  }

  /**
   * ======================== Subcontainers ========================
   */
  const monerodSub = sdk.SubContainer.of(
    effects,
    { imageId: 'monerod' },
    sdk.Mounts.of().mountVolume({
      volume: sdk.volumes.monerod,
      subpath: null,
      mountpoint: '/home/monero/.bitmonero',
      readonly: false,
    }),
    'monerod',
  )

  const walletRpcSub = sdk.SubContainer.of(
    effects,
    { imageId: 'wallet-rpc' },
    sdk.Mounts.of().mountVolume({
      volume: sdk.volumes.wallet,
      subpath: null,
      mountpoint: '/home/monero/wallet',
      readonly: false,
    }),
    'wallet-rpc',
  )

  /**
   * ======================== Maintenance flags ========================
   */
  const { dbSalvage, resync } = (await storeJson.read().once()) || {
    dbSalvage: false,
    resync: false,
  }

  if (dbSalvage) {
    await storeJson.merge(effects, { dbSalvage: false })
  }

  if (resync) {
    const rootfs = await monerodSub.rootfs
    await rm(`${rootfs}/home/monero/.bitmonero/lmdb`, {
      force: true,
      recursive: true,
    })
    await storeJson.merge(effects, { resync: false })
  }

  /**
   * ======================== Daemons ========================
   */
  return sdk.Daemons.of(effects)
    .addOneshot('nocow', {
      // Btrfs CoW fragments the LMDB database into millions of extents,
      // degrading performance and stalling StartOS's pre-update volume
      // snapshot for minutes. chattr +C marks dirs and empty files nodatacow
      // (new files inherit it from their dir); it is a silent no-op on files
      // that already contain data, so an existing data.mdb only picks it up
      // after a resync. Same pattern as bitcoind's nocow oneshot.
      subcontainer: monerodSub,
      exec: {
        command: [
          'sh',
          '-c',
          'find /home/monero/.bitmonero \\( -type d -o -type f \\) -exec chattr +C {} +',
        ],
        user: 'root',
      },
      requires: [],
    })
    .addOneshot('seed-ban-list', {
      // The simple-monerod image bundles a community-maintained ban list at
      // /home/monero/ban_list.txt. Seed it into the volume on first start (or
      // when the volume's file is empty) so monerod actually picks it up;
      // user edits via the Edit Ban List action are preserved on subsequent
      // starts because the file is then non-empty.
      subcontainer: monerodSub,
      exec: {
        command: [
          'sh',
          '-c',
          'if [ ! -s /home/monero/.bitmonero/ban_list.txt ]; then if [ -f /home/monero/ban_list.txt ]; then cp /home/monero/ban_list.txt /home/monero/.bitmonero/ban_list.txt; else touch /home/monero/.bitmonero/ban_list.txt; fi; fi',
        ],
        user: 'root',
      },
      requires: [],
    })
    .addOneshot('chown-monerod', {
      subcontainer: monerodSub,
      exec: {
        command: ['chown', '-R', 'monero:monero', '/home/monero/.bitmonero'],
        user: 'root',
      },
      requires: ['seed-ban-list'],
    })
    .addOneshot('chown-wallet', {
      subcontainer: walletRpcSub,
      exec: {
        command: ['chown', '-R', 'monero:monero', '/home/monero/wallet'],
        user: 'root',
      },
      requires: [],
    })
    .addDaemon('monerod', {
      subcontainer: monerodSub,
      exec: {
        command: [
          'monerod',
          '--non-interactive',
          '--config-file',
          '/home/monero/.bitmonero/monero.conf',
          ...anonymityArgs,
          ...(dbSalvage ? ['--db-salvage'] : []),
        ],
      },
      ready: {
        display: i18n('Monero Daemon'),
        gracePeriod: 30_000,
        fn: () =>
          sdk.healthCheck.checkPortListening(effects, rpcRestrictedPort, {
            successMessage: i18n('Monero RPC is ready and accepting requests'),
            errorMessage: i18n('Monero RPC is unreachable'),
          }),
      },
      requires: ['chown-monerod', 'nocow'],
    })
    .addDaemon('wallet-rpc', {
      subcontainer: walletRpcSub,
      exec: {
        command: [
          'monero-wallet-rpc',
          '--non-interactive',
          '--config-file',
          '/home/monero/wallet/monero-wallet-rpc.conf',
        ],
      },
      ready: {
        display: i18n('Wallet RPC'),
        fn: () =>
          sdk.healthCheck.checkPortListening(effects, walletRpcPort, {
            successMessage: i18n('Wallet RPC is ready'),
            errorMessage: i18n('Wallet RPC is unreachable'),
          }),
      },
      requires: ['monerod', 'chown-wallet'],
    })
    .addDaemon('unrestricted-rpc', {
      subcontainer: null,
      exec: {
        fn: (_, abort) =>
          serveUnrestrictedRpc(rpcUnrestrictedPort, rpcPort, gateLogin, abort),
      },
      ready: {
        display: i18n('Unrestricted RPC'),
        fn: () =>
          sdk.healthCheck.checkPortListening(effects, rpcUnrestrictedPort, {
            successMessage: i18n('Other services can use the unrestricted RPC'),
            errorMessage: i18n('The unrestricted RPC is unreachable'),
          }),
      },
      requires: ['monerod'],
    })
    .addHealthCheck('sync-progress', {
      ready: {
        display: i18n('Blockchain Sync Progress'),
        fn: async () => {
          try {
            const res = await digestFetch(
              `http://127.0.0.1:${rpcRestrictedPort}/json_rpc`,
              'POST',
              JSON.stringify({
                jsonrpc: '2.0',
                id: '0',
                method: 'get_info',
              }),
              'application/json',
              rpcCreds,
            )

            if (res.status !== 200) {
              return {
                message: `${i18n('Unexpected RPC response')}: ${res.status}`,
                result: 'failure',
              }
            }

            const info = JSON.parse(res.body)?.result
            if (info?.synchronized) {
              return {
                message: i18n('Monero is fully synced'),
                result: 'success',
              }
            }

            const height = info?.height ?? 0
            const target = info?.target_height ?? 0
            if (target > 0 && target > height) {
              const percentage = ((height * 100) / target).toFixed(2)
              return {
                message: i18n('Syncing blocks...${percentage}%', {
                  percentage,
                }),
                result: 'loading',
              }
            }

            return {
              message: i18n('Syncing blocks...'),
              result: 'loading',
            }
          } catch {
            return {
              message: i18n('Monero is starting…'),
              result: 'starting',
            }
          }
        },
      },
      requires: ['monerod'],
    })
    .addHealthCheck('tor', {
      ready: {
        display: 'Tor',
        // A failure here waits on the user; retrying every second only floods the log.
        trigger: sdk.trigger.statusTrigger(30_000, { starting: 1_000 }),
        fn: () => {
          if (!anyTorUse) {
            return {
              result: 'disabled',
              message: i18n('No Tor intents enabled'),
            }
          }
          if (!torInstalled) {
            return {
              result: 'disabled',
              message: i18n('Tor is not installed'),
            }
          }
          if (!torRunning) {
            return {
              result: 'disabled',
              message: i18n('Tor is not running'),
            }
          }
          if (store.torInbound && !peerOnionAddress) {
            return {
              result: 'failure',
              message: i18n(
                'Inbound enabled but no .onion address on the Peer interface — add a Tor address to the Peer interface, then restart.',
              ),
            }
          }
          return {
            result: 'success',
            message: inboundReady
              ? i18n('Inbound and outbound connections')
              : i18n('Outbound only'),
          }
        },
      },
      requires: [],
    })
    .addHealthCheck('clearnet', {
      ready: {
        display: i18n('Clearnet'),
        fn: () => {
          if (store.outboundProxy !== 'none') {
            return {
              result: 'disabled',
              message: i18n('Excluded by outbound proxy'),
            }
          }
          return {
            result: 'success',
            message: hasPublicIpv4
              ? i18n('Inbound and outbound connections')
              : i18n('Outbound only. Publish an IP address to enable inbound.'),
          }
        },
      },
      requires: [],
    })
})
