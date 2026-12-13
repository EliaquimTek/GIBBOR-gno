// Network configuration. Every value can be overridden from the URL, e.g.
//   index.html?rpc=http://127.0.0.1:26657&chain=dev&pkg=gno.land/r/dev/gibbor&web=http://127.0.0.1:8888
// which is how the local gnodev demo runs.
const params = new URLSearchParams(location.search);

export const CONFIG = {
  chainId: params.get("chain") || "onyx-1",
  rpc: params.get("rpc") || "https://rpc.onyx.testnets.gno.land:443",
  // Replaced by scripts/deploy.sh with the real deploy path.
  pkgPath: params.get("pkg") || "gno.land/r/REPLACE_WITH_YOUR_ADDRESS/gibbor",
  gnoweb: params.get("web") || "https://onyx.testnets.gno.land",
  pollMs: 4000,
};
