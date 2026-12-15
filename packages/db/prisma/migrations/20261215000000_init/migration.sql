-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "ArtifactState" AS ENUM ('Draft', 'Anchored', 'Verified', 'Open', 'Flowing', 'Returned');

-- CreateTable
CREATE TABLE "IndexerCursor" (
    "key" TEXT NOT NULL,
    "lastBlock" BIGINT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IndexerCursor_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "ArtifactMetadata" (
    "hash" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "website" TEXT,
    "x" TEXT,
    "telegram" TEXT,
    "logo" BYTEA,
    "logoType" TEXT,
    "banner" BYTEA,
    "bannerType" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArtifactMetadata_pkey" PRIMARY KEY ("hash")
);

-- CreateTable
CREATE TABLE "Artifact" (
    "id" INTEGER NOT NULL,
    "creator" TEXT NOT NULL,
    "runeName" TEXT NOT NULL,
    "symbol" TEXT NOT NULL,
    "divisibility" INTEGER NOT NULL,
    "supply" DECIMAL(78,0) NOT NULL,
    "metadataURI" TEXT NOT NULL,
    "state" "ArtifactState" NOT NULL,
    "etchTxid" TEXT,
    "runeBlock" BIGINT,
    "runeTx" INTEGER,
    "token" TEXT,
    "receipt" TEXT NOT NULL,
    "draftTx" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Artifact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ArtifactEvent" (
    "id" TEXT NOT NULL,
    "artifactId" INTEGER NOT NULL,
    "fromState" "ArtifactState" NOT NULL,
    "toState" "ArtifactState" NOT NULL,
    "receipt" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "txHash" TEXT NOT NULL,
    "blockNumber" BIGINT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ArtifactEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EtchTracking" (
    "artifactId" INTEGER NOT NULL,
    "txid" TEXT NOT NULL,
    "confirmations" INTEGER NOT NULL,
    "blockHeight" INTEGER,
    "runestoneName" TEXT,
    "matches" BOOLEAN NOT NULL,
    "detail" TEXT NOT NULL,
    "verifyTx" TEXT,
    "checkedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EtchTracking_pkey" PRIMARY KEY ("artifactId")
);

-- CreateTable
CREATE TABLE "Market" (
    "artifactId" INTEGER NOT NULL,
    "token" TEXT NOT NULL,
    "creator" TEXT NOT NULL,
    "feeBps" INTEGER NOT NULL,
    "rewardShareBps" INTEGER NOT NULL,
    "antiSnipeEnds" TIMESTAMP(3) NOT NULL,
    "antiSnipeMaxEth" DECIMAL(78,0) NOT NULL,
    "native" BOOLEAN NOT NULL,
    "batchSeconds" INTEGER NOT NULL,
    "tradingOpensAt" TIMESTAMP(3) NOT NULL,
    "virtualEth" DECIMAL(78,0) NOT NULL,
    "supply" DECIMAL(78,0) NOT NULL,
    "realEth" DECIMAL(78,0) NOT NULL,
    "tokenReserve" DECIMAL(78,0) NOT NULL,
    "volumeEth" DECIMAL(78,0) NOT NULL DEFAULT 0,
    "feesEth" DECIMAL(78,0) NOT NULL DEFAULT 0,
    "tradeCount" INTEGER NOT NULL DEFAULT 0,
    "launchTx" TEXT NOT NULL,
    "launchedAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Market_pkey" PRIMARY KEY ("artifactId")
);

-- CreateTable
CREATE TABLE "Trade" (
    "id" TEXT NOT NULL,
    "artifactId" INTEGER NOT NULL,
    "trader" TEXT NOT NULL,
    "isBuy" BOOLEAN NOT NULL,
    "ethAmount" DECIMAL(78,0) NOT NULL,
    "tokenAmount" DECIMAL(78,0) NOT NULL,
    "fee" DECIMAL(78,0) NOT NULL,
    "ethReserve" DECIMAL(78,0) NOT NULL,
    "tokenReserve" DECIMAL(78,0) NOT NULL,
    "txHash" TEXT NOT NULL,
    "blockNumber" BIGINT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Trade_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Holder" (
    "artifactId" INTEGER NOT NULL,
    "address" TEXT NOT NULL,
    "balance" DECIMAL(78,0) NOT NULL,
    "heldSince" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Holder_pkey" PRIMARY KEY ("artifactId","address")
);

-- CreateTable
CREATE TABLE "BlindBatch" (
    "artifactId" INTEGER NOT NULL,
    "commitEnd" TIMESTAMP(3) NOT NULL,
    "revealEnd" TIMESTAMP(3) NOT NULL,
    "walletCap" DECIMAL(78,0) NOT NULL,
    "requirePass" BOOLEAN NOT NULL,
    "participants" INTEGER NOT NULL DEFAULT 0,
    "revealedCount" INTEGER NOT NULL DEFAULT 0,
    "totalDeposits" DECIMAL(78,0) NOT NULL DEFAULT 0,
    "totalRevealed" DECIMAL(78,0) NOT NULL DEFAULT 0,
    "tokensOut" DECIMAL(78,0) NOT NULL DEFAULT 0,
    "clearingPriceE18" DECIMAL(78,0) NOT NULL DEFAULT 0,
    "settled" BOOLEAN NOT NULL DEFAULT false,
    "settleTx" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BlindBatch_pkey" PRIMARY KEY ("artifactId")
);

-- CreateTable
CREATE TABLE "OriginPassLeaf" (
    "index" INTEGER NOT NULL,
    "commitment" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OriginPassLeaf_pkey" PRIMARY KEY ("index")
);

-- CreateTable
CREATE TABLE "OriginPassIssuance" (
    "hmac" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OriginPassIssuance_pkey" PRIMARY KEY ("hmac")
);

-- CreateTable
CREATE TABLE "OriginPassRoot" (
    "root" TEXT NOT NULL,
    "issuedCount" INTEGER NOT NULL,
    "ruleSummary" TEXT NOT NULL,
    "txHash" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OriginPassRoot_pkey" PRIMARY KEY ("root")
);

-- CreateTable
CREATE TABLE "PassUse" (
    "nullifierHash" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "account" TEXT NOT NULL,
    "txHash" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PassUse_pkey" PRIMARY KEY ("nullifierHash")
);

-- CreateTable
CREATE TABLE "VaultReturn" (
    "id" INTEGER NOT NULL,
    "token" TEXT NOT NULL,
    "holder" TEXT NOT NULL,
    "amount" DECIMAL(78,0) NOT NULL,
    "btcAddress" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "btcTxid" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "txHash" TEXT NOT NULL,

    CONSTRAINT "VaultReturn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VaultEvent" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amount" DECIMAL(78,0) NOT NULL,
    "account" TEXT,
    "btcTxid" TEXT,
    "btcHeight" BIGINT,
    "circulating" DECIMAL(78,0),
    "delta" DECIMAL(78,0),
    "txHash" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VaultEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RewardRound" (
    "id" INTEGER NOT NULL,
    "artifactId" INTEGER NOT NULL,
    "merkleRoot" TEXT NOT NULL,
    "total" DECIMAL(78,0) NOT NULL,
    "claimed" DECIMAL(78,0) NOT NULL DEFAULT 0,
    "holders" INTEGER NOT NULL,
    "snapshotBlock" BIGINT NOT NULL,
    "minHoldSeconds" INTEGER NOT NULL,
    "capPerHolder" DECIMAL(78,0) NOT NULL,
    "minPayout" DECIMAL(78,0) NOT NULL,
    "claimDeadline" TIMESTAMP(3) NOT NULL,
    "closed" BOOLEAN NOT NULL DEFAULT false,
    "tree" JSONB,
    "txHash" TEXT NOT NULL,
    "postedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RewardRound_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RewardClaim" (
    "id" TEXT NOT NULL,
    "roundId" INTEGER NOT NULL,
    "account" TEXT NOT NULL,
    "amount" DECIMAL(78,0) NOT NULL,
    "txHash" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RewardClaim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PqAccount" (
    "id" INTEGER NOT NULL,
    "owner" TEXT NOT NULL,
    "pqKeyHash" TEXT NOT NULL,
    "recoveryHash" TEXT NOT NULL,
    "recoveryBytes" INTEGER NOT NULL,
    "pendingOwner" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PqAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PqEvent" (
    "id" TEXT NOT NULL,
    "accountId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "token" TEXT,
    "amount" DECIMAL(78,0),
    "account" TEXT,
    "txHash" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PqEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PqAttestation" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "messageHash" TEXT NOT NULL,
    "verified" BOOLEAN NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PqAttestation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Edition" (
    "tokenId" INTEGER NOT NULL,
    "artifactId" INTEGER NOT NULL,
    "owner" TEXT NOT NULL,
    "serial" INTEGER NOT NULL,
    "seedHeight" BIGINT NOT NULL,
    "listingWei" DECIMAL(78,0),
    "mintTx" TEXT NOT NULL,
    "mintedAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Edition_pkey" PRIMARY KEY ("tokenId")
);

-- CreateTable
CREATE TABLE "EditionEvent" (
    "id" TEXT NOT NULL,
    "tokenId" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "from" TEXT,
    "to" TEXT,
    "priceWei" DECIMAL(78,0),
    "txHash" TEXT NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EditionEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BtcBlock" (
    "height" INTEGER NOT NULL,
    "hash" TEXT NOT NULL,
    "txHash" TEXT NOT NULL,
    "postedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BtcBlock_pkey" PRIMARY KEY ("height")
);

-- CreateTable
CREATE TABLE "AgentAction" (
    "id" TEXT NOT NULL,
    "policy" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "input" JSONB NOT NULL,
    "output" JSONB,
    "status" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgentAction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Artifact_creator_idx" ON "Artifact"("creator");

-- CreateIndex
CREATE INDEX "Artifact_state_idx" ON "Artifact"("state");

-- CreateIndex
CREATE INDEX "ArtifactEvent_artifactId_blockNumber_idx" ON "ArtifactEvent"("artifactId", "blockNumber");

-- CreateIndex
CREATE INDEX "Trade_artifactId_timestamp_idx" ON "Trade"("artifactId", "timestamp");

-- CreateIndex
CREATE INDEX "Trade_trader_idx" ON "Trade"("trader");

-- CreateIndex
CREATE INDEX "Holder_address_idx" ON "Holder"("address");

-- CreateIndex
CREATE UNIQUE INDEX "OriginPassLeaf_commitment_key" ON "OriginPassLeaf"("commitment");

-- CreateIndex
CREATE INDEX "VaultEvent_token_timestamp_idx" ON "VaultEvent"("token", "timestamp");

-- CreateIndex
CREATE INDEX "RewardRound_artifactId_idx" ON "RewardRound"("artifactId");

-- CreateIndex
CREATE UNIQUE INDEX "PqAccount_owner_key" ON "PqAccount"("owner");

-- CreateIndex
CREATE INDEX "PqEvent_accountId_idx" ON "PqEvent"("accountId");

-- CreateIndex
CREATE INDEX "Edition_artifactId_idx" ON "Edition"("artifactId");

-- CreateIndex
CREATE INDEX "EditionEvent_tokenId_idx" ON "EditionEvent"("tokenId");

-- CreateIndex
CREATE INDEX "AgentAction_createdAt_idx" ON "AgentAction"("createdAt");

-- AddForeignKey
ALTER TABLE "ArtifactEvent" ADD CONSTRAINT "ArtifactEvent_artifactId_fkey" FOREIGN KEY ("artifactId") REFERENCES "Artifact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EtchTracking" ADD CONSTRAINT "EtchTracking_artifactId_fkey" FOREIGN KEY ("artifactId") REFERENCES "Artifact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Market" ADD CONSTRAINT "Market_artifactId_fkey" FOREIGN KEY ("artifactId") REFERENCES "Artifact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Trade" ADD CONSTRAINT "Trade_artifactId_fkey" FOREIGN KEY ("artifactId") REFERENCES "Market"("artifactId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Holder" ADD CONSTRAINT "Holder_artifactId_fkey" FOREIGN KEY ("artifactId") REFERENCES "Market"("artifactId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardClaim" ADD CONSTRAINT "RewardClaim_roundId_fkey" FOREIGN KEY ("roundId") REFERENCES "RewardRound"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

