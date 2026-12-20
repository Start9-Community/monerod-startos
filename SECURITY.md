# Security Policy

This policy covers the Monero StartOS package: the code in this repository, any patches it
carries, and how it configures and runs Monero. A vulnerability in Monero itself belongs
with its upstream project; follow upstream's
[Vulnerability Response Process](https://github.com/monero-project/meta/blob/master/VULNERABILITY_RESPONSE_PROCESS.md).

## Reporting a vulnerability

Email your report privately, never in a public issue, pull request or discussion:

- Email: <kn0wmad@neuro.black>
- OpenPGP key: `8834 A2C6 E40A B2C4 B9D8  E52B 4620 576B D3DA BF06`, below.

```
-----BEGIN PGP PUBLIC KEY BLOCK-----

mG8EayAD5hMFK4EEACIDAwT9Ilzeuz8temsCSND0Cb7QD+3Yqi6FcmoWHynrBt0q
P+e17MCFq5Jn+gf/l8T7t9Yk8H8XGqD5S2bb8rMcOaF3914n/mtuZaljGJDTu7fn
i0Jg30mZLZ/WJIpMkg/ClAG0MmtuMHdtYWQgKEFuYXJjaHkgPT0gRnJlZWRvbSkg
PGtuMHdtYWRAbmV1cm8uYmxhY2s+iK8EExMJADgWIQSINKLG5AqyxLnY5StGIFdr
09q/BgUCayAD5gIbAwULCQgHAgYVCgkICwIEFgIDAQIeAQIXgAAKCRBGIFdr09q/
BkdqAX9D2gWbSdLHVSnJ0S0UaVhg3PWlGK77UpOuTrsNPNckLFRMwa5MFjwDgqLY
594ox80BeOTOg/RYOtRed5PSw7KMe6NMTmuxa2SSYkkcQaJcyQRuX0nmQLyx9SyM
26cLDmj8uHMEayAD5hIFK4EEACIDAwRoFgHB8wjw20FL72NIuAck3qdQzFFlgrl5
aMfqVvXJL9vjTxd5p3eFTWTX/y4fM9FtDy0oDHMiDoQFumpThMO1rhjYY+3R/etw
aGj9m/p/HXyIJLXwSujcuW7kA2rpLiwDAQkJiJgEGBMJACAWIQSINKLG5AqyxLnY
5StGIFdr09q/BgUCayAD5gIbDAAKCRBGIFdr09q/BqMjAX95ghPUWyVUJxiiyCjZ
LQmXRb709vbrWK8tJw2zCsnJtDRHeR8oS8V9Ui7HL+E8Lm0BgIRCNJ9PIMC9ne7i
J1lSjGLTCvmWVbJgr3c0AP7J3G4wRTbnKzNpPLPXWDAsph9TrQ==
=OG6H
-----END PGP PUBLIC KEY BLOCK-----
```

Include:

- The package version exactly as StartOS shows it, such as `1.2.3:0`.
- What an attacker gains, and what access they need to start.
- Steps to reproduce, ideally from a fresh install.
- Whether you want credit in the release notes, and the name to use.
