// Network configuration.
//
//   index.html                → mainnet (gnoland-1), the default
//   index.html?net=testnet    → Onyx testnet (onyx-1)
//   index.html?rpc=http://127.0.0.1:26657&chain=dev&pkg=gno.land/r/dev/gibbor&web=http://127.0.0.1:8888
//                             → local gnodev
//
// scripts/deploy.sh fills in the package paths after each deploy.
const params = new URLSearchParams(location.search);

export const NETWORKS = {
  mainnet: {
    label: "Mainnet",
    chainId: "gnoland-1",
    rpc: "https://rpc.gno.land:443",
    gnoweb: "https://gno.land",
    pkgPath: "gno.land/r/g1z5trycum6hhq253xddmpsj8ec20mt2ql8pc8jt/gibbor", // @mainnet
  },
  testnet: {
    label: "Testnet",
    chainId: "onyx-1",
    rpc: "https://rpc.onyx.testnets.gno.land:443",
    gnoweb: "https://onyx.testnets.gno.land",
    pkgPath: "gno.land/r/g1z5trycum6hhq253xddmpsj8ec20mt2ql8pc8jt/gibbor/v2", // @testnet
  },
};

const deployed = (n) => !NETWORKS[n].pkgPath.includes("REPLACE_WITH");
const wanted = params.get("net");
const netName = NETWORKS[wanted] ? wanted : deployed("mainnet") ? "mainnet" : "testnet";
const net = NETWORKS[netName];

export const CONFIG = {
  network: params.get("chain") ? "custom" : netName,
  label: params.get("chain") ? params.get("chain") : net.label,
  chainId: params.get("chain") || net.chainId,
  rpc: params.get("rpc") || net.rpc,
  pkgPath: params.get("pkg") || net.pkgPath,
  gnoweb: params.get("web") || net.gnoweb,
  pollMs: 4000,
};
