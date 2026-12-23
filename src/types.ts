import { z } from 'zod';
import { type Hex, isHex, zeroHash } from 'viem';

export const AgentExecutionProofSchema = z.object({
  // The registry reserves these sentinels and rejects them on-chain, so accepting
  // them here would report a proof valid that can never be anchored.
  agentId: z.string()
    .refine((val): val is Hex => isHex(val) && val.length === 66, {
      message: 'agentId must be a 32-byte hex string (0x...)',
    })
    .refine((val) => val.toLowerCase() !== zeroHash, {
      message: 'agentId must not be the zero sentinel',
    }),
  stateHash: z.string()
    .refine((val): val is Hex => isHex(val) && val.length === 66, {
      message: 'stateHash must be a 32-byte hex string (0x...)',
    })
    .refine((val) => val.toLowerCase() !== zeroHash, {
      message: 'stateHash must not be the zero sentinel',
    }),
  computationEpoch: z.bigint().min(1n).max(2n ** 256n - 1n),
  // The registry reserves zero sentinels only for agentId and stateHash;
  // a zero x402ReceiptHash is valid and must remain schema-valid here.
  x402ReceiptHash: z.string().refine((val): val is Hex => isHex(val) && val.length === 66, {
    message: 'x402ReceiptHash must be a 32-byte hex string (0x...)',
  }),
  zkProof: z.string().refine((val): val is Hex => isHex(val) && /^0x(?:[0-9a-fA-F]{2})+$/.test(val), {
    message: 'zkProof must be a non-empty hex string of whole bytes',
  }),
  timestamp: z.number().int().positive().max(Number.MAX_SAFE_INTEGER, {
    message: 'timestamp must be a safe integer (at most 2^53 - 1)',
  }).optional(),
});

export type AgentExecutionProof = z.infer<typeof AgentExecutionProofSchema>;

export interface AttestationVerificationResult {
  valid: boolean;
  attestationDigest: Hex;
  epoch: bigint;
  agentId: Hex;
  rejectionReason?: string;
}

export interface KiteNetworkConfig {
  name: string;
  chainId: number;
  rpcUrl: string;
  contractAddress: Hex;
  facilitatorUrl: string;
}

/**
 * Shipped defaults are frozen: relays fall back to these objects, so a mutation
 * by one caller would otherwise silently redirect every later default relay.
 */
export const KITE_TESTNET_CONFIG: Readonly<KiteNetworkConfig> = Object.freeze({
  name: 'Kite Testnet',
  chainId: 2368,
  rpcUrl: 'https://rpc-testnet.gokite.ai',
  contractAddress: '0x89c57532A1553FBe98a008fe3960098f9E7C0572',
  facilitatorUrl: 'https://facilitator-testnet.gokite.ai',
});

export const KITE_MAINNET_CONFIG: Readonly<KiteNetworkConfig> = Object.freeze({
  name: 'Kite Mainnet',
  chainId: 2366,
  rpcUrl: 'https://rpc.gokite.ai',
  contractAddress: '0x2A1553fbe98a008fe3960098f9e7c057289C5753',
  facilitatorUrl: 'https://facilitator.gokite.ai',
});
