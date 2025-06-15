"use client"

import React from 'react';
import type { DataBucket } from '../types/dataBucket';

interface DataBucketPanelProps {
  buckets: DataBucket[];
  activeBucketId: string | null;
  onBucketClick: (bucketId: string) => void;
  onBucketDelete: (bucketId: string) => void;
  onBucketPause: (bucketId: string) => void;
  onBucketResume: (bucketId: string) => void;
  onBucketRename: (bucketId: string, newName: string) => void;
  onBucketRetrySmaller: (bucketId: string, customRadius?: number) => void;
  onRadiusPreview?: (bucketId: string, newRadius: number | null) => void;
}

export const DataBucketPanel: React.FC<DataBucketPanelProps> = ({
  buckets,
  activeBucketId,
  onBucketClick,
  onBucketDelete,
  onBucketPause,
  onBucketResume,
  onBucketRename,
  onBucketRetrySmaller,
  onRadiusPreview
}) => {
  const [editingBucketId, setEditingBucketId] = React.useState<string | null>(null);
  const [editingName, setEditingName] = React.useState('');
  const [adjustingRadiusBucketId, setAdjustingRadiusBucketId] = React.useState<string | null>(null);
  const [previewRadius, setPreviewRadius] = React.useState<number>(0);

  const handleRenameStart = (bucket: DataBucket) => {
    setEditingBucketId(bucket.id);
    setEditingName(bucket.name);
  };

  const handleRenameComplete = () => {
    if (editingBucketId && editingName.trim()) {
      onBucketRename(editingBucketId, editingName.trim());
    }
    setEditingBucketId(null);
    setEditingName('');
  };

  const handleRenameCancel = () => {
    setEditingBucketId(null);
    setEditingName('');
  };

  const handleRadiusAdjustStart = (bucket: DataBucket) => {
    const maxRadius = Math.max(bucket.radiusKm - 0.1, 0.4);
    setAdjustingRadiusBucketId(bucket.id);
    setPreviewRadius(maxRadius);
    if (onRadiusPreview) {
      onRadiusPreview(bucket.id, maxRadius);
    }
  };

  const handleRadiusAdjustCancel = () => {
    if (adjustingRadiusBucketId && onRadiusPreview) {
      onRadiusPreview(adjustingRadiusBucketId, null); // 미리보기 제거
    }
    setAdjustingRadiusBucketId(null);
    setPreviewRadius(0);
  };

  const handleRadiusChange = (newRadius: number) => {
    setPreviewRadius(newRadius);
    if (adjustingRadiusBucketId && onRadiusPreview) {
      onRadiusPreview(adjustingRadiusBucketId, newRadius);
    }
  };

  const handleRadiusConfirm = () => {
    if (adjustingRadiusBucketId) {
      // 사용자가 선택한 반경으로 재시도
      onBucketRetrySmaller(adjustingRadiusBucketId, previewRadius);
      handleRadiusAdjustCancel();
    }
  };

  if (buckets.length === 0) return null;

  return (
    <div className="absolute bottom-4 left-4 right-4 z-10 bg-white dark:bg-gray-800 rounded-lg shadow-lg p-3">
      <h3 className="text-sm font-medium mb-2 text-gray-700 dark:text-gray-300">
        데이터 영역 ({buckets.length}개)
      </h3>
      
      <div className="flex space-x-3 overflow-x-auto pb-2">
        {buckets.map((bucket) => (
          <div
            key={bucket.id}
            className={`
              w-36 flex-shrink-0 p-2 rounded-lg border-2 cursor-pointer transition-all
              ${activeBucketId === bucket.id 
                ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20' 
                : 'border-gray-200 dark:border-gray-600 hover:border-gray-300 dark:hover:border-gray-500'
              }
            `}
            onClick={() => onBucketClick(bucket.id)}
          >
            {/* 헤더 - 색상 도트 + 이름 */}
            <div className="flex items-center gap-2 mb-1">
              <div 
                className="w-3 h-3 rounded-full flex-shrink-0"
                style={{ backgroundColor: bucket.color }}
              />
              {editingBucketId === bucket.id ? (
                <input
                  type="text"
                  value={editingName}
                  onChange={(e) => setEditingName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleRenameComplete();
                    if (e.key === 'Escape') handleRenameCancel();
                  }}
                  onBlur={handleRenameComplete}
                  onClick={(e) => e.stopPropagation()}
                  className="flex-1 px-1 py-0 text-xs font-medium border rounded dark:bg-gray-700"
                  autoFocus
                />
              ) : (
                <span 
                  className="flex-1 text-xs font-medium text-gray-900 dark:text-white cursor-text truncate"
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    handleRenameStart(bucket);
                  }}
                >
                  {bucket.name}
                </span>
              )}
            </div>
            
            {/* 반경 정보 */}
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-gray-600 dark:text-gray-400">{bucket.radiusKm}km</span>
              <div 
                className="p-1 text-gray-600 hover:text-gray-800 dark:text-gray-300 dark:hover:text-gray-100 cursor-help bg-gray-100 dark:bg-gray-700 rounded"
                title={`${bucket.center.latitude.toFixed(6)}, ${bucket.center.longitude.toFixed(6)}`}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </div>
            </div>
            
            {/* 상태 및 데이터 수 */}
            <div className="mb-2">
              {/* 상태별 표시 - 컴팩트 */}
              {bucket.status === 'loading' && (
                <>
                  <div className="text-xs text-blue-600 dark:text-blue-400 mb-1">
                    {bucket.loadingProgress.currentCount.toLocaleString()}건
                  </div>
                  {bucket.loadingProgress.currentCount > 0 && (
                    <div className="w-full bg-gray-200 dark:bg-gray-600 rounded-full h-1 mb-1">
                      <div 
                        className="bg-blue-500 h-1 rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.min(
                            (bucket.loadingProgress.currentCount / bucket.loadingProgress.estimatedTotal) * 100, 
                            100
                          )}%`
                        }}
                      />
                    </div>
                  )}
                </>
              )}
              {bucket.status === 'completed' && (
                <>
                  <div className="text-xs text-green-600 dark:text-green-400 mb-1">
                    {bucket.data.length.toLocaleString()}건
                  </div>
                  {bucket.limitReached && (
                    <div className="text-yellow-600 dark:text-yellow-400 text-xs mb-1">
                      ⚠️ 제한도달
                    </div>
                  )}
                </>
              )}
              
              {bucket.status === 'error' && (
                <div className="text-xs text-red-600 dark:text-red-400">
                  오류
                </div>
              )}
              
              {bucket.status === 'cancelled' && (
                <div className="text-xs text-gray-500">
                  취소됨
                </div>
              )}
              
              {bucket.status === 'paused' && (
                <div className="text-xs text-orange-600 dark:text-orange-400">
                  일시정지
                </div>
              )}
              
              {bucket.status === 'pending' && (
                <div className="text-xs text-blue-600 dark:text-blue-400">
                  대기중{bucket.queuePosition ? ` (${bucket.queuePosition})` : ''}
                </div>
              )}
            </div>
            
            {/* 액션 버튼들 - 아이콘만 */}
            <div className="flex justify-center gap-1 mt-2">
              {bucket.status === 'loading' && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onBucketPause(bucket.id);
                  }}
                  className="p-1 text-orange-600 hover:text-orange-800 dark:text-orange-400 dark:hover:text-orange-300"
                  title="일시정지"
                >
                  <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z" />
                  </svg>
                </button>
              )}
              {bucket.status === 'paused' && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onBucketResume(bucket.id);
                  }}
                  className="p-1 text-green-600 hover:text-green-800 dark:text-green-400 dark:hover:text-green-300"
                  title="재개"
                >
                  <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                </button>
              )}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  if (confirm(`"${bucket.name}" 영역을 삭제하시겠습니까?`)) {
                    onBucketDelete(bucket.id);
                  }
                }}
                className="p-1 text-red-600 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300"
                title="삭제"
              >
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </button>
              
              {/* 반경 조절 버튼 (제한 도달 시) */}
              {bucket.status === 'completed' && bucket.limitReached && bucket.radiusKm > 0.4 && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRadiusAdjustStart(bucket);
                  }}
                  className="p-1 text-yellow-600 hover:text-yellow-800 dark:text-yellow-400 dark:hover:text-yellow-300"
                  title="반경 조절하여 재시도"
                >
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                </button>
              )}
            </div>
            
            {/* 반경 조절 슬라이더 (제한 도달 시) */}
            {bucket.status === 'completed' && bucket.limitReached && bucket.radiusKm > 0.4 && adjustingRadiusBucketId === bucket.id && (
              <div className="mt-2 p-2 bg-transparent border border-gray-200 dark:border-gray-600 rounded">
                <div className="text-xs text-center mb-1 text-gray-600 dark:text-gray-400">{previewRadius.toFixed(1)}km</div>
                <input
                  type="range"
                  min="0.4"
                  max={bucket.radiusKm - 0.1}
                  step="0.1"
                  value={previewRadius}
                  onChange={(e) => handleRadiusChange(Number(e.target.value))}
                  className="w-full h-1 bg-gray-200 rounded-lg appearance-none cursor-pointer dark:bg-gray-600"
                  onClick={(e) => e.stopPropagation()}
                />
                <div className="flex gap-1 mt-1">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRadiusConfirm();
                    }}
                    className="flex-1 px-1 py-0.5 text-xs bg-green-500 hover:bg-green-600 text-white rounded"
                  >
                    ✓
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRadiusAdjustCancel();
                    }}
                    className="flex-1 px-1 py-0.5 text-xs bg-gray-500 hover:bg-gray-600 text-white rounded"
                  >
                    ✕
                  </button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
      
      <div className="mt-2 pt-2 border-t border-gray-200 dark:border-gray-600 text-xs text-gray-500 dark:text-gray-400 text-center">
        더블클릭: 이름변경 | 툴팁: 상세정보
      </div>
    </div>
  );
};