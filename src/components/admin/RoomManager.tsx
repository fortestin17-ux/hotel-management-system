import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Property, RoomType, RoomUnit, HousekeepingStatus } from '../../types/hotel';
import { useHotelStore } from '../../services/store';
import { formatAUD } from '../../utils/formatters';
import { 
  Plus, 
  BedDouble, 
  Wrench, 
  CheckCircle2, 
  Sparkles, 
  SlidersHorizontal,
  Edit2
} from 'lucide-react';
import { getLocalizedStatus } from '../../utils/localization';

interface RoomManagerProps {
  property: Property;
  store: ReturnType<typeof useHotelStore>;
}

export const RoomManager: React.FC<RoomManagerProps> = ({ property, store }) => {
  const { t } = useTranslation();
  const { state, updateRoomUnitStatus, updateRoomTypePrice, addRoomUnit } = store;

  const [activeTab, setActiveTab] = useState<'units' | 'types'>('units');
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [newPriceVal, setNewPriceVal] = useState<number>(0);

  // New room unit state
  const [showAddUnitModal, setShowAddUnitModal] = useState<boolean>(false);
  const [newRoomNumber, setNewRoomNumber] = useState<string>('');
  const [newRoomTypeId, setNewRoomTypeId] = useState<string>('');
  const [newFloor, setNewFloor] = useState<string>('Level 1');

  const propertyRoomTypes = state.roomTypes.filter(rt => rt.propertyId === property.id);
  const propertyUnits = state.roomUnits.filter(u => u.propertyId === property.id);

  // B25: close the editor only when the save worked, so a rejected price
  // (the store raises the toast) can be corrected instead of silently lost.
  const handleSavePrice = async (roomTypeId: string) => {
    const result = await updateRoomTypePrice(roomTypeId, newPriceVal);
    if (result.success) setEditingPriceId(null);
  };

  const handleCreateRoomUnit = () => {
    if (!newRoomNumber || !newRoomTypeId) {
      alert('Please enter room number and select room type.');
      return;
    }

    addRoomUnit({
      propertyId: property.id,
      roomTypeId: newRoomTypeId,
      roomNumber: newRoomNumber,
      floor: newFloor,
      status: 'clean'
    });

    setShowAddUnitModal(false);
    setNewRoomNumber('');
  };

  return (
    <div className="space-y-6">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div>
          <h2 className="text-xl font-bold font-display text-slate-900 dark:text-white">
            Property Room & Unit Management
          </h2>
          <p className="text-xs text-slate-500">
            Configure room types vs individual physical room units for {property.name}.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
            <button
              onClick={() => setActiveTab('units')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                activeTab === 'units'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Physical Room Units ({propertyUnits.length})
            </button>
            <button
              onClick={() => setActiveTab('types')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                activeTab === 'types'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Room Types & Base Rates ({propertyRoomTypes.length})
            </button>
          </div>

          <button
            onClick={() => setShowAddUnitModal(true)}
            className="flex items-center gap-1.5 px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-medium text-xs rounded-xl shadow-xs transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Physical Room</span>
          </button>
        </div>
      </div>

      {/* Physical Units Grid View */}
      {activeTab === 'units' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {propertyUnits.map(unit => {
            const rt = propertyRoomTypes.find(t => t.id === unit.roomTypeId);

            return (
              <div
                key={unit.id}
                className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-3 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-lg font-bold text-slate-900 dark:text-white">
                      Room {unit.roomNumber}
                    </span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      unit.status === 'clean' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' :
                      unit.status === 'dirty' ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' :
                      unit.status === 'inspected' ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300' :
                      'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300'
                    }`}>
                      {getLocalizedStatus(unit.status, t)}
                    </span>
                  </div>

                  <span className="text-xs text-slate-500 font-medium block mt-1">
                    {rt?.name || 'Suite'} • {unit.floor}
                  </span>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                  <span className="text-slate-400">Toggle Status:</span>
                  <select
                    value={unit.status}
                    onChange={(e) => updateRoomUnitStatus(unit.id, e.target.value as HousekeepingStatus)}
                    className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-[11px] font-semibold py-1 px-2 rounded-lg border border-slate-200 dark:border-slate-700"
                  >
                    <option value="clean">Clean</option>
                    <option value="dirty">Dirty</option>
                    <option value="in_cleaning">In Cleaning</option>
                    <option value="inspected">Inspected</option>
                    <option value="out_of_service">Out of Service</option>
                  </select>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Room Types & Base Night Rates */}
      {activeTab === 'types' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {propertyRoomTypes.map(rt => (
            <div
              key={rt.id}
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs flex flex-col justify-between space-y-4"
            >
              <div className="flex items-start gap-4">
                <img
                  src={rt.image}
                  alt={rt.name}
                  className="w-24 h-24 object-cover rounded-xl shrink-0"
                />
                <div className="space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 bg-emerald-50 dark:bg-emerald-950 px-2 py-0.5 rounded">
                    {rt.category}
                  </span>
                  <h3 className="text-base font-bold font-display text-slate-900 dark:text-white">
                    {rt.name}
                  </h3>
                  <p className="text-xs text-slate-500 line-clamp-2">
                    {rt.description}
                  </p>
                  <span className="text-xs text-slate-400 block font-medium">
                    Max: {rt.maxAdults} Adults | Size: {rt.sizeSqm}m²
                  </span>
                </div>
              </div>

              {/* Base Price Edit */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-semibold">Base Nightly Price</span>
                  {editingPriceId === rt.id ? (
                    <div className="flex items-center gap-2 mt-1">
                      <input
                        type="number"
                        min={1}
                        max={100000}
                        step="any"
                        value={newPriceVal}
                        onChange={(e) => setNewPriceVal(Number(e.target.value))}
                        className="w-24 bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded-lg border border-slate-300 font-mono font-bold"
                      />
                      <button
                        onClick={() => handleSavePrice(rt.id)}
                        className="px-2.5 py-1 bg-emerald-700 text-white font-semibold rounded-lg"
                      >
                        Save
                      </button>
                    </div>
                  ) : (
                    <span className="text-xl font-bold font-display text-slate-900 dark:text-white tabular-nums">
                      {formatAUD(rt.basePriceAUD)}
                    </span>
                  )}
                </div>

                {editingPriceId !== rt.id && (
                  <button
                    onClick={() => {
                      setEditingPriceId(rt.id);
                      setNewPriceVal(rt.basePriceAUD);
                    }}
                    className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold hover:underline"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    <span>Edit Price</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Unit Modal */}
      {showAddUnitModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-2xl w-full max-w-md p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-lg font-bold font-display text-slate-900 dark:text-white">
                Add Physical Room Unit
              </h3>
              <button onClick={() => setShowAddUnitModal(false)} className="text-slate-400">✕</button>
            </div>

            <div className="space-y-4 text-xs">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700 dark:text-slate-300">Room Number / Identification *</label>
                <input
                  type="text"
                  value={newRoomNumber}
                  onChange={(e) => setNewRoomNumber(e.target.value)}
                  placeholder="e.g. 107 or Villa 5"
                  className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white p-2.5 rounded-xl border border-slate-200 dark:border-slate-700"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700 dark:text-slate-300">Room Type *</label>
                <select
                  value={newRoomTypeId}
                  onChange={(e) => setNewRoomTypeId(e.target.value)}
                  className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white p-2.5 rounded-xl border border-slate-200 dark:border-slate-700"
                >
                  <option value="">-- Select Room Type --</option>
                  {propertyRoomTypes.map(t => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="font-semibold text-slate-700 dark:text-slate-300">Floor / Wing</label>
                <input
                  type="text"
                  value={newFloor}
                  onChange={(e) => setNewFloor(e.target.value)}
                  placeholder="e.g. Level 2 or North Wing"
                  className="w-full bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white p-2.5 rounded-xl border border-slate-200 dark:border-slate-700"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
              <button
                onClick={() => setShowAddUnitModal(false)}
                className="px-4 py-2 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-xs rounded-xl"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateRoomUnit}
                className="px-4 py-2 bg-emerald-700 text-white font-semibold text-xs rounded-xl shadow-xs"
              >
                Create Room
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
