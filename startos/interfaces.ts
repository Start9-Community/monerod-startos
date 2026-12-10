import { moneroConfFile } from './fileModels/monero.conf'
import { i18n } from './i18n'
import { sdk } from './sdk'
import {
  p2pOnionPort,
  p2pPort,
  peerHostId,
  peerInterfaceId,
  rpcRestrictedHostId,
  rpcRestrictedInterfaceId,
  rpcRestrictedPort,
  rpcUnrestrictedHostId,
  rpcUnrestrictedPort,
  walletRpcHostId,
  walletRpcInterfaceId,
  walletRpcPort,
  zmqPubsubHostId,
  zmqPubsubInterfaceId,
  zmqPubsubPort,
} from './utils'

export const setInterfaces = sdk.setupInterfaces(async ({ effects }) => {
  const receipts = []

  // Peer-to-peer interface
  const peerMulti = sdk.MultiHost.of(effects, peerHostId)
  // No exported interface: off the LAN, though every service on the bridge reaches it.
  await peerMulti.bindPort(p2pOnionPort, {
    protocol: null,
    transport: 'tcp',
    preferredExternalPort: p2pOnionPort,
    addSsl: null,
    secure: { ssl: false },
  })
  const peerOrigin = await peerMulti.bindPort(p2pPort, {
    protocol: null,
    transport: 'tcp',
    addSsl: null,
    preferredExternalPort: p2pPort,
    secure: { ssl: false },
  })
  const peer = sdk.createInterface(effects, {
    name: i18n('Peer Interface'),
    id: peerInterfaceId,
    description: i18n(
      'The peer-to-peer interface for exchanging blocks and transactions',
    ),
    type: 'p2p',
    masked: false,
    schemeOverride: null,
    username: null,
    path: '',
    query: {},
  })
  receipts.push(await peerOrigin.export([peer]))

  // Restricted RPC interface
  const rpcMulti = sdk.MultiHost.of(effects, rpcRestrictedHostId)
  const rpcOrigin = await rpcMulti.bindPort(rpcRestrictedPort, {
    protocol: 'http',
    preferredExternalPort: rpcRestrictedPort,
  })
  const rpc = sdk.createInterface(effects, {
    name: i18n('RPC Interface'),
    id: rpcRestrictedInterfaceId,
    description: i18n('The restricted RPC interface for wallet connections'),
    type: 'api',
    masked: false,
    schemeOverride: null,
    username: null,
    path: '',
    query: {},
  })
  receipts.push(await rpcOrigin.export([rpc]))

  // Unrestricted RPC for other services: no exported interface, so it stays off
  // the LAN; only the bridge reaches it, through the login unrestrictedRpc.ts enforces.
  await sdk.MultiHost.of(effects, rpcUnrestrictedHostId).bindPort(
    rpcUnrestrictedPort,
    {
      protocol: null,
      transport: 'tcp',
      preferredExternalPort: rpcUnrestrictedPort,
      addSsl: null,
      secure: { ssl: false },
    },
  )

  // Wallet RPC interface
  const walletMulti = sdk.MultiHost.of(effects, walletRpcHostId)
  const walletOrigin = await walletMulti.bindPort(walletRpcPort, {
    protocol: 'http',
    preferredExternalPort: walletRpcPort,
  })
  const wallet = sdk.createInterface(effects, {
    name: i18n('Wallet RPC Interface'),
    id: walletRpcInterfaceId,
    description: i18n(
      'The wallet RPC interface for server-side wallet management',
    ),
    type: 'api',
    masked: false,
    schemeOverride: null,
    username: null,
    path: '',
    query: {},
  })
  receipts.push(await walletOrigin.export([wallet]))

  // ZMQ pub-sub (only when ZMQ is enabled in config)
  const conf = await moneroConfFile.read().once()
  if (conf && conf.zmq) {
    const zmqPubMulti = sdk.MultiHost.of(effects, zmqPubsubHostId)
    const zmqPubOrigin = await zmqPubMulti.bindPort(zmqPubsubPort, {
      preferredExternalPort: zmqPubsubPort,
      protocol: null,
      transport: 'tcp',
      addSsl: null,
      secure: { ssl: false },
    })
    const zmqPub = sdk.createInterface(effects, {
      name: i18n('ZeroMQ Pub-Sub Interface'),
      id: zmqPubsubInterfaceId,
      description: i18n('The ZeroMQ publish-subscribe interface'),
      type: 'api',
      masked: false,
      schemeOverride: null,
      username: null,
      path: '',
      query: {},
    })
    receipts.push(await zmqPubOrigin.export([zmqPub]))
  }

  return receipts
})
