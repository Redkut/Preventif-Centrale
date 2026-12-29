import React from 'react';
import { EquipmentSparePart } from '../../types/nocibe';

export const PAGE_SIZE = 100;

export type EquipmentSortKey =
  | 'manufacturerRef'
  | 'sectionNo'
  | 'designation'
  | 'baseQtyType'
  | 'qtyInstalled'
  | 'fleetQty'
  | 'code_article'
  | 'qte_totale'
  | 'en_da_cmd'
  | 'toOrder'
  | 'surplus';

export interface PendingImportState {
  fileName: string;
  sheetName: string;
  items: EquipmentSparePart[];
  stats: {
    total: number;
    matchedByCode: number;
    matchedByDesc: number;
    unmatched: number;
  };
}

export const filterInputStyle: React.CSSProperties = {
  width: '100%',
  minWidth: 72,
  padding: '4px 6px',
  fontSize: 11.5,
  borderRadius: 6,
  border: '1px solid var(--border-color, #cbd5e1)',
  background: 'transparent',
  color: 'inherit',
  outline: 'none',
};
