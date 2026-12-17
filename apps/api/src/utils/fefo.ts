import type { FefoAllocationResult, FefoAllocationSlice } from '@pharmacy-erp/shared';
import { ApiError } from './apiError.js';

export interface ConversionEdge {
  fromUnitId: string;
  toUnitId: string;
  conversionFactor: number;
}

/**
 * Converts a quantity from `unitId` into `baseUnitId` using directed per-medicine conversion edges.
 * Supports multi-tier packaging (e.g., Box -> Strip -> Tablet) via BFS while guarding against cycles.
 */
export function convertToBaseUnits(
  quantity: number,
  unitId: string,
  baseUnitId: string,
  conversions: ConversionEdge[],
): number {
  if (quantity <= 0) {
    throw new ApiError(400, 'INVALID_QUANTITY', 'Quantity must be positive');
  }
  if (unitId === baseUnitId) {
    if (!Number.isInteger(quantity)) {
      throw new ApiError(
        400,
        'INVALID_BASE_QUANTITY',
        'Base unit quantity must be a whole integer',
      );
    }
    return quantity;
  }

  const queue: Array<{ unitId: string; multiplier: number }> = [{ unitId, multiplier: 1 }];
  const visited = new Set<string>([unitId]);

  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const edge of conversions) {
      if (edge.fromUnitId !== current.unitId) continue;
      if (edge.conversionFactor <= 0) continue;
      const nextMult = current.multiplier * edge.conversionFactor;
      if (edge.toUnitId === baseUnitId) {
        const baseQty = quantity * nextMult;
        const rounded = Math.round(baseQty);
        if (Math.abs(baseQty - rounded) > 1e-6 || rounded <= 0) {
          throw new ApiError(
            400,
            'INVALID_UNIT_CONVERSION',
            'Converted quantity must equal a positive integer in base units',
          );
        }
        return rounded;
      }
      if (!visited.has(edge.toUnitId)) {
        visited.add(edge.toUnitId);
        queue.push({ unitId: edge.toUnitId, multiplier: nextMult });
      }
    }
  }

  throw new ApiError(
    400,
    'UNIT_CONVERSION_NOT_CONFIGURED',
    'No conversion path configured from selected unit to medicine base unit',
  );
}

export function calculateMarginPercent(purchasePrice: number, retailPrice: number): number {
  if (retailPrice <= 0) return 0;
  const margin = ((retailPrice - purchasePrice) / retailPrice) * 100;
  return Number(margin.toFixed(2));
}

export function classifyExpiry(
  expiryDate: Date,
  referenceDate: Date = new Date(),
): {
  daysToExpiry: number;
  expiryStatus: 'OK' | 'NEAR_90' | 'NEAR_60' | 'CRITICAL_30' | 'EXPIRED';
} {
  const todayUtc = Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate(),
  );
  const expUtc = Date.UTC(
    expiryDate.getUTCFullYear(),
    expiryDate.getUTCMonth(),
    expiryDate.getUTCDate(),
  );
  const daysToExpiry = Math.floor((expUtc - todayUtc) / (1000 * 60 * 60 * 24));

  if (daysToExpiry <= 0) return { daysToExpiry, expiryStatus: 'EXPIRED' };
  if (daysToExpiry <= 30) return { daysToExpiry, expiryStatus: 'CRITICAL_30' };
  if (daysToExpiry <= 60) return { daysToExpiry, expiryStatus: 'NEAR_60' };
  if (daysToExpiry <= 90) return { daysToExpiry, expiryStatus: 'NEAR_90' };
  return { daysToExpiry, expiryStatus: 'OK' };
}

export interface BatchCandidate {
  id: string;
  batchNumber: string;
  expiryDate: Date;
  createdAt: Date;
  quantityAvailable: number;
  isBlocked: boolean;
  purchasePrice: number;
  salePrice: number;
}

export function allocateFefoBatches(
  medicineId: string,
  batches: BatchCandidate[],
  requestedQtyBase: number,
  options: { now?: Date; manualBatchId?: string } = {},
): FefoAllocationResult {
  const now = options.now ?? new Date();
  if (requestedQtyBase <= 0) {
    throw new ApiError(400, 'INVALID_QUANTITY', 'Requested quantity must be positive');
  }

  if (options.manualBatchId) {
    const manual = batches.find((b) => b.id === options.manualBatchId);
    if (!manual) {
      throw new ApiError(404, 'BATCH_NOT_FOUND', 'Selected batch not found for this medicine');
    }
    if (manual.isBlocked) {
      throw new ApiError(400, 'BATCH_BLOCKED', `Batch ${manual.batchNumber} is blocked`);
    }
    const { expiryStatus } = classifyExpiry(manual.expiryDate, now);
    if (expiryStatus === 'EXPIRED') {
      throw new ApiError(400, 'BATCH_EXPIRED', `Batch ${manual.batchNumber} is expired`);
    }
    if (manual.quantityAvailable < requestedQtyBase) {
      throw new ApiError(
        400,
        'INSUFFICIENT_STOCK',
        `Batch ${manual.batchNumber} only has ${manual.quantityAvailable} base units available`,
      );
    }

    return {
      medicineId,
      requestedQtyBase,
      allocatedQtyBase: requestedQtyBase,
      shortfallQtyBase: 0,
      slices: [
        {
          batchId: manual.id,
          batchNumber: manual.batchNumber,
          expiryDate: manual.expiryDate.toISOString().slice(0, 10),
          allocatedQtyBase: requestedQtyBase,
          purchasePrice: manual.purchasePrice,
          salePrice: manual.salePrice,
        },
      ],
    };
  }

  // Filter out expired, blocked, and zero-stock batches; sort earliest expiry first (FEFO)
  const validBatches = batches
    .filter((b) => {
      if (b.isBlocked || b.quantityAvailable <= 0) return false;
      return classifyExpiry(b.expiryDate, now).expiryStatus !== 'EXPIRED';
    })
    .sort((a, b) => {
      const expDiff = a.expiryDate.getTime() - b.expiryDate.getTime();
      if (expDiff !== 0) return expDiff;
      return a.createdAt.getTime() - b.createdAt.getTime();
    });

  let remaining = requestedQtyBase;
  const slices: FefoAllocationSlice[] = [];

  for (const batch of validBatches) {
    if (remaining <= 0) break;
    const take = Math.min(remaining, batch.quantityAvailable);
    slices.push({
      batchId: batch.id,
      batchNumber: batch.batchNumber,
      expiryDate: batch.expiryDate.toISOString().slice(0, 10),
      allocatedQtyBase: take,
      purchasePrice: batch.purchasePrice,
      salePrice: batch.salePrice,
    });
    remaining -= take;
  }

  const allocatedQtyBase = requestedQtyBase - remaining;
  return {
    medicineId,
    requestedQtyBase,
    allocatedQtyBase,
    shortfallQtyBase: remaining,
    slices,
  };
}
