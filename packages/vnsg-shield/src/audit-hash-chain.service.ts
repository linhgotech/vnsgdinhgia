import crypto from 'node:crypto';

export const VNSG_GENESIS_PREV_HASH = '0'.repeat(64);

export interface AuditChainEntryInput {
  tenantId: string;
  sequenceNo: number;
  entityType: string;
  entityId: string;
  action: string;
  actorUserId?: string | null;
  payload: Record<string, unknown>;
  createdAtIso: string;
  prevHash: string;
}

export interface AuditChainRecord extends AuditChainEntryInput {
  recordHash: string;
}

export interface AuditChainVerificationResult {
  valid: boolean;
  checkedCount: number;
  brokenAtSequence: number | null;
  reason: string | null;
  merkleRoot: string;
}

export function canonicalJsonStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJsonStringify(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const sortedKeys = Object.keys(obj).sort();
  const pairs = sortedKeys
    .filter((k) => obj[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${canonicalJsonStringify(obj[k])}`);
  return `{${pairs.join(',')}}`;
}

export class AuditHashChainService {
  public computeRecordHash(entry: AuditChainEntryInput): string {
    const canonicalPayload = canonicalJsonStringify(entry.payload);
    const preimage = [
      entry.prevHash,
      entry.tenantId,
      String(entry.sequenceNo),
      entry.entityType,
      entry.entityId,
      entry.action,
      entry.actorUserId ?? 'SYSTEM',
      canonicalPayload,
      entry.createdAtIso,
    ].join('|');

    return crypto.createHash('sha256').update(preimage, 'utf8').digest('hex');
  }

  public createSignedRecord(entry: AuditChainEntryInput): AuditChainRecord {
    const recordHash = this.computeRecordHash(entry);
    return {
      ...entry,
      recordHash,
    };
  }

  public computeMerkleRoot(hashes: string[]): string {
    if (hashes.length === 0) {
      return VNSG_GENESIS_PREV_HASH;
    }
    let layer = [...hashes];
    while (layer.length > 1) {
      const nextLayer: string[] = [];
      for (let i = 0; i < layer.length; i += 2) {
        const left = layer[i];
        const right = layer[i + 1] ?? left;
        const combined = crypto
          .createHash('sha256')
          .update(`${left}:${right}`, 'utf8')
          .digest('hex');
        nextLayer.push(combined);
      }
      layer = nextLayer;
    }
    return layer[0];
  }

  public verifyChainIntegrity(records: AuditChainRecord[]): AuditChainVerificationResult {
    const sorted = [...records].sort((a, b) => a.sequenceNo - b.sequenceNo);
    let expectedPrevHash = VNSG_GENESIS_PREV_HASH;

    for (let idx = 0; idx < sorted.length; idx++) {
      const record = sorted[idx];
      const expectedSeq = idx + 1;

      if (record.sequenceNo !== expectedSeq) {
        return {
          valid: false,
          checkedCount: idx,
          brokenAtSequence: record.sequenceNo,
          reason: `SEQUENCE_GAP: Mong đợi sequenceNo=${expectedSeq}, thực tế=${record.sequenceNo}`,
          merkleRoot: this.computeMerkleRoot(sorted.map((r) => r.recordHash)),
        };
      }

      if (record.prevHash !== expectedPrevHash) {
        return {
          valid: false,
          checkedCount: idx,
          brokenAtSequence: record.sequenceNo,
          reason: `PREV_HASH_MISMATCH tại sequenceNo=${record.sequenceNo}`,
          merkleRoot: this.computeMerkleRoot(sorted.map((r) => r.recordHash)),
        };
      }

      const recomputed = this.computeRecordHash(record);
      if (recomputed !== record.recordHash) {
        return {
          valid: false,
          checkedCount: idx,
          brokenAtSequence: record.sequenceNo,
          reason: `RECORD_HASH_TAMPERED tại sequenceNo=${record.sequenceNo}`,
          merkleRoot: this.computeMerkleRoot(sorted.map((r) => r.recordHash)),
        };
      }

      expectedPrevHash = record.recordHash;
    }

    return {
      valid: true,
      checkedCount: sorted.length,
      brokenAtSequence: null,
      reason: null,
      merkleRoot: this.computeMerkleRoot(sorted.map((r) => r.recordHash)),
    };
  }
}
