import React from 'react';
import { Equipment, EquipmentSparePart, SparePart } from '../types/nocibe';
import { useEquipmentSparePartsState } from './equipmentSpareParts/useEquipmentSparePartsState';
import { useEquipmentSparePartsActions } from './equipmentSpareParts/useEquipmentSparePartsActions';
import { EquipmentSparePartsToolbar } from './equipmentSpareParts/EquipmentSparePartsToolbar';
import { EquipmentSparePartsTable } from './equipmentSpareParts/EquipmentSparePartsTable';
import { EquipmentSparePartsModals } from './equipmentSpareParts/EquipmentSparePartsModals';

interface Props {
  equipmentSpareParts: EquipmentSparePart[];
  storeParts: SparePart[];
  equipments?: Equipment[];
  onUpdateEquipmentSpareParts: (items: EquipmentSparePart[]) => void;
}

export function EquipmentSparePartsView({
  equipmentSpareParts,
  storeParts,
  equipments = [],
  onUpdateEquipmentSpareParts,
}: Props) {
  const state = useEquipmentSparePartsState(
    equipmentSpareParts,
    storeParts,
    onUpdateEquipmentSpareParts,
    equipments
  );
  const actions = useEquipmentSparePartsActions(
    equipmentSpareParts,
    storeParts,
    onUpdateEquipmentSpareParts,
    state
  );

  return (
    <div className="stack-16">
      <EquipmentSparePartsToolbar state={state} actions={actions} />
      <EquipmentSparePartsTable state={state} actions={actions} />
      <EquipmentSparePartsModals state={state} actions={actions} />
    </div>
  );
}
