-- CreateTable
CREATE TABLE "EtchRelay" (
    "artifactId" INTEGER NOT NULL,
    "amountWei" DECIMAL(78,0) NOT NULL,
    "deadline" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "feeRate" INTEGER,
    "costSats" INTEGER,
    "commitTxid" TEXT,
    "commitHex" TEXT,
    "commitValue" INTEGER,
    "revealTxid" TEXT,
    "revealHex" TEXT,
    "fulfillTx" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EtchRelay_pkey" PRIMARY KEY ("artifactId")
);
