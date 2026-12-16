/**
 * Testnet creator actions for Runes etched on Signet: fund the creator, draft, anchor, launch, trade.
 * The creator is WALLET2 (never the deployer, whose address must not appear on the site).
 *
 *   STEP=fund                                   deployer → creator, only if the creator is low
 *   STEP=draft NAME=OBSIDIANEMBER SYMBOL=ᛟ DIV=2 SUPPLY=21000000 DESC="..."
 *   STEP=anchor ID=1 TXID=<reveal txid>
 *   STEP=launch ID=1 MODE=mirror|native DEV=0.001
 *   STEP=buy ID=1 ETH=0.0005      STEP=sell ID=1 PCT=10
 *   STEP=editions-config ID=1 BURN=1000 MAX=64      STEP=editions-mint ID=1
 *   STEP=claim ROUND=1
 *   STEP=attest ID=1 REVEAL=<reveal txid> [RESERVE=<base units still held> OUTPOINT=<txid:vout holding them>]   operator attests the Signet reserve
 *   STEP=return ID=1 AMOUNT=<base units> BTC=tb1…   creator asks to take mirror units back to Bitcoin
 *   STEP=fulfil RID=1 BTCTX=<Signet transfer txid>   operator burns the units once the Runes landed on Signet
 *   STEP=artifacts                                   list artifacts and their states
 *   STEP=batch-launch ID=4 MIN=10                    open the market through a Blind Batch (wallet cap 0.05 ETH)
 *   STEP=batch-commit ID=4 BID=0.0006 DEPOSIT=0.001  seal the bid with the web app's ML-KEM note on the commit tx
 *   STEP=batch-reveal ID=4                           reopen the note from chain (no local copy) and reveal
 *   STEP=batch-settle ID=4      STEP=batch-claim ID=4
 */
import hre from "hardhat";
import { readFileSync } from "node:fs";
import { bidKey, keyMessage, openBid, sealBid } from "../../../apps/web/src/lib/sealed-bid.js";

const { ethers, networkName } = await hre.network.create();
if (networkName !== "rhTestnet") throw new Error("testnet-launch runs on rhTestnet only");
const chainId = (await ethers.provider.getNetwork()).chainId;
if (chainId !== 46630n) throw new Error(`chain ${chainId} is not Robinhood Chain testnet`);

const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} is required`);
  return v;
};
const d = JSON.parse(readFileSync("deployments/rhTestnet.json", "utf8")).contracts;
const SITE = "https://testnet.rune4663.com";
const [deployer] = await ethers.getSigners();
const creator = new ethers.Wallet(env("WALLET2_PRIVATE_KEY"), ethers.provider);
const registry = (await ethers.getContractAt("RuneOriginRegistry", d.registry.proxy)).connect(creator);
const launchpad = (await ethers.getContractAt("RuneLaunchpad", d.launchpad.proxy)).connect(creator);

async function send(label: string, p: Promise<{ hash: string; wait(): Promise<{ gasUsed: bigint; gasPrice?: bigint; status?: number | null } | null> }>) {
  const tx = await p;
  const r = await tx.wait();
  if (!r || r.status !== 1) throw new Error(`${label} failed: ${tx.hash}`);
  console.log(`${label} ${tx.hash} gas=${r.gasUsed} cost=${ethers.formatEther(r.gasUsed * (r.gasPrice ?? 0n))} ETH`);
  return r;
}

const step = env("STEP");
console.log(`chain=${chainId} creator=${creator.address.slice(0, 6)}… step=${step}`);

if (step === "fund") {
  const bal = await ethers.provider.getBalance(creator.address);
  if (bal >= ethers.parseEther("0.003")) console.log(`creator already holds ${ethers.formatEther(bal)} ETH`);
  else await send("fund", deployer!.sendTransaction({ to: creator.address, value: ethers.parseEther("0.006") }));
} else if (step === "draft") {
  const fd = new FormData();
  fd.set("description", env("DESC"));
  fd.set("website", "https://testnet.rune4663.com");
  fd.set("x", "rune4663");
  fd.set("telegram", "");
  const res = await fetch(`${SITE}/api/metadata`, { method: "POST", body: fd });
  if (!res.ok) throw new Error(`metadata upload: ${res.status} ${await res.text()}`);
  const uri = ((await res.json()) as { data: { uri: string } }).data.uri;
  await send("createDraft", registry.getFunction("createDraft")(env("NAME"), env("SYMBOL"), Number(env("DIV")), BigInt(env("SUPPLY")), uri));
  console.log(`artifact id ${await registry.getFunction("artifactCount")()}`);
} else if (step === "anchor") {
  const txid = env("TXID");
  if (!/^[0-9a-f]{64}$/.test(txid)) throw new Error("TXID must be 64 lowercase hex characters");
  await send("anchor", registry.getFunction("anchor")(BigInt(env("ID")), `0x${txid}`));
} else if (step === "launch") {
  const native = env("MODE") === "native";
  const charter = { feeBps: 100, rewardShareBps: 3000, antiSnipeSeconds: native ? 0 : 600, antiSnipeMaxEth: native ? 0n : ethers.parseEther("0.05"), native, batchSeconds: 0, batchRequirePass: false };
  await send("launch", launchpad.getFunction("launch")(BigInt(env("ID")), charter, 0, { value: ethers.parseEther(process.env.DEV ?? "0") }));
} else if (step === "buy") {
  const id = BigInt(env("ID"));
  const value = ethers.parseEther(env("ETH"));
  const [quote] = (await launchpad.getFunction("quoteBuy")(id, value)) as [bigint, bigint];
  await send("buy", launchpad.getFunction("buy")(id, (quote * 99n) / 100n, { value }));
} else if (step === "sell") {
  const id = BigInt(env("ID"));
  const token = (await launchpad.getFunction("markets")(id))[1] as string;
  const erc20 = (await ethers.getContractAt("RuneMirrorToken", token)).connect(creator);
  const amount = (((await erc20.getFunction("balanceOf")(creator.address)) as bigint) * BigInt(env("PCT"))) / 100n;
  await send("approve", erc20.getFunction("approve")(d.launchpad.proxy, amount));
  const [quote] = (await launchpad.getFunction("quoteSell")(id, amount)) as [bigint, bigint];
  await send("sell", launchpad.getFunction("sell")(id, amount, (quote * 99n) / 100n));
} else if (step === "editions-config" || step === "editions-mint") {
  const id = BigInt(env("ID"));
  const editions = (await ethers.getContractAt("RuneEditions", d.editions.proxy)).connect(creator);
  const token = (await launchpad.getFunction("markets")(id))[1] as string;
  const decimals = Number(await (await ethers.getContractAt("RuneMirrorToken", token)).getFunction("decimals")());
  if (step === "editions-config") {
    await send("configure", editions.getFunction("configure")(id, BigInt(env("BURN")) * 10n ** BigInt(decimals), Number(env("MAX"))));
  } else {
    if (((await editions.getFunction("latestBtcHeight")()) as bigint) === 0n) throw new Error("no Bitcoin block posted yet; wait for the operator worker");
    const burn = ((await editions.getFunction("collections")(id)) as unknown as bigint[])[0]!;
    const erc20 = (await ethers.getContractAt("RuneMirrorToken", token)).connect(creator);
    await send("approve", erc20.getFunction("approve")(d.editions.proxy, burn));
    await send("mint", editions.getFunction("mint")(id));
  }
} else if (step === "claim") {
  const round = env("ROUND");
  const res = await fetch(`${SITE}/api/v1/rewards/${round}/${creator.address}`);
  if (!res.ok) throw new Error(`proof: ${res.status} ${await res.text()}`);
  const { amount, proof } = ((await res.json()) as { data: { amount: string; proof: string[] } }).data;
  const rewards = (await ethers.getContractAt("RuneRewardRounds", d.rewards.proxy)).connect(creator);
  await send("claim", rewards.getFunction("claim")(BigInt(round), BigInt(amount), proof));
} else if (step === "attest") {
  // The reserve is the premine sitting in the reveal's first non-OP_RETURN output, read back from Esplora.
  const id = BigInt(env("ID"));
  const reveal = env("REVEAL");
  const esplora = process.env.SIGNET_API_URL ?? "https://mempool.space/signet/api";
  // The Runes sit in the reveal's output 1 until a transfer moves the rest on; OUTPOINT names the current holder output.
  const [holdTx, holdVout] = (process.env.OUTPOINT ?? `${reveal}:1`).split(":");
  const tx = (await (await fetch(`${esplora}/tx/${holdTx}`)).json()) as { status: { confirmed: boolean; block_height?: number } };
  const outspend = (await (await fetch(`${esplora}/tx/${holdTx}/outspend/${holdVout}`)).json()) as { spent: boolean };
  if (!tx.status.confirmed || outspend.spent) throw new Error("holder output not confirmed, or already spent");
  const tip = Number(await (await fetch(`${esplora}/blocks/tip/height`)).text());
  const a = (await registry.getFunction("artifact")(id)) as unknown as { supply: bigint; divisibility: bigint; token: string };
  const reserve = process.env.RESERVE ? BigInt(process.env.RESERVE) : BigInt(a.supply) * 10n ** BigInt(a.divisibility);
  const vault = (await ethers.getContractAt("RuneMirrorVault", d.vault.proxy)).connect(deployer!);
  await send("attestReserve", vault.getFunction("attestReserve")(a.token, reserve, tip));
} else if (step === "return") {
  const id = BigInt(env("ID"));
  const token = (await launchpad.getFunction("markets")(id))[1] as string;
  const amount = BigInt(env("AMOUNT"));
  const erc20 = (await ethers.getContractAt("RuneMirrorToken", token)).connect(creator);
  const vault = (await ethers.getContractAt("RuneMirrorVault", d.vault.proxy)).connect(creator);
  await send("approve", erc20.getFunction("approve")(d.vault.proxy, amount));
  await send("requestReturn", vault.getFunction("requestReturn")(token, amount, env("BTC")));
  console.log(`return id ${await vault.getFunction("returnCount")()}`);
} else if (step === "fulfil") {
  const txid = env("BTCTX");
  if (!/^[0-9a-f]{64}$/.test(txid)) throw new Error("BTCTX must be a txid");
  const vault = (await ethers.getContractAt("RuneMirrorVault", d.vault.proxy)).connect(deployer!);
  await send("fulfillReturn", vault.getFunction("fulfillReturn")(BigInt(env("RID")), `0x${txid}`));
} else if (step === "artifacts") {
  const n = (await registry.getFunction("artifactCount")()) as bigint;
  for (let i = 1n; i <= n; i++) {
    const a = (await registry.getFunction("artifact")(i)) as unknown as { runeName: string; state: bigint; creator: string; token: string };
    console.log(`#${i} ${a.runeName} state=${a.state} creator=${a.creator === creator.address ? "creator" : "other"} token=${a.token !== ethers.ZeroAddress}`);
  }
} else if (step.startsWith("batch-")) {
  const id = BigInt(env("ID"));
  const batch = (await ethers.getContractAt("RuneBlindBatch", d.batch.proxy)).connect(creator);
  const key = async () => bidKey((await creator.signMessage(keyMessage(Number(chainId)))) as `0x${string}`);
  if (step === "batch-launch") {
    const charter = { feeBps: 100, rewardShareBps: 3000, antiSnipeSeconds: 600, antiSnipeMaxEth: ethers.parseEther("0.05"), native: false, batchSeconds: Number(process.env.MIN ?? "10") * 60, batchRequirePass: false };
    await send("launch (blind batch)", launchpad.getFunction("launch")(id, charter, 0));
    const b = await batch.getFunction("batches")(id);
    console.log(`commit until ${new Date(Number(b.commitEnd) * 1000).toISOString()}, reveal until ${new Date(Number(b.revealEnd) * 1000).toISOString()}`);
  } else if (step === "batch-commit") {
    const amount = ethers.parseEther(env("BID"));
    const salt = ethers.hexlify(ethers.randomBytes(32)) as `0x${string}`;
    const commitment = ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["uint256", "address", "uint256", "bytes32"], [id, creator.address, amount, salt]));
    const note = await sealBid((await key()).publicKey, amount, salt);
    const call = await batch.getFunction("commit").populateTransaction(id, commitment, { a: [0, 0], b: [[0, 0], [0, 0]], c: [0, 0], root: 0, nullifierHash: 0 });
    await send("commit + ML-KEM note", creator.sendTransaction({ to: call.to, data: ethers.concat([call.data!, note]), value: ethers.parseEther(env("DEPOSIT")) }));
  } else if (step === "batch-reveal") {
    const logs = await batch.queryFilter(batch.filters.Committed!(id, creator.address), JSON.parse(readFileSync("deployments/rhTestnet.json", "utf8")).startBlock);
    const tx = await ethers.provider.getTransaction(logs[0]!.transactionHash);
    const bid = await openBid((await key()).secretKey, tx!.data as `0x${string}`);
    if (!bid) throw new Error("no note this wallet can open");
    console.log(`note opened from chain: bid ${ethers.formatEther(bid.amount)} ETH`);
    await send("reveal", batch.getFunction("reveal")(id, bid.amount, bid.salt));
  } else if (step === "batch-settle") {
    await send("settle", batch.getFunction("settle")(id));
  } else if (step === "batch-claim") {
    await send("claim", batch.getFunction("claim")(id));
  }
} else {
  throw new Error(`unknown STEP ${step}`);
}
