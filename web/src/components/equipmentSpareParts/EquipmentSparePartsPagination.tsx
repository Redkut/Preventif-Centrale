import React from 'react';

interface Props {
  currentPage: number;
  totalPages: number;
  onPageChange: (updater: (p: number) => number) => void;
}

export const EquipmentSparePartsPagination: React.FC<Props> = ({
  currentPage,
  totalPages,
  onPageChange,
}) => {
  if (totalPages <= 1) return null;
  return (
    <div className="gtg-pagination">
      <span>
        Page {currentPage} / {totalPages}
      </span>
      <div className="gtg-pagination-btns">
        <button
          type="button"
          disabled={currentPage <= 1}
          onClick={() => onPageChange((p) => Math.max(1, p - 1))}
          className="btn btn-ghost btn-sm"
        >
          Précédent
        </button>
        <button
          type="button"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange((p) => Math.min(totalPages, p + 1))}
          className="btn btn-ghost btn-sm"
        >
          Suivant
        </button>
      </div>
    </div>
  );
};
