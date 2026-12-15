/** The exact text a Bitcoin wallet signs (BIP-322) to bind its eligibility to one Origin Pass commitment. */
export const passMessage = (network: string, commitment: string) => `RUNE4663 Origin Pass\nNetwork: ${network}\nCommitment: ${commitment}`;
