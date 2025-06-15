// hooks/useCrimeBuckets.ts
import React, { useState, useCallback, useRef } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { supabase } from '../lib/supabase';
import type { Crime } from '../lib/supabase';
import type { DataBucket } from '../types/dataBucket';
import { checkBoundsOverlap, getNextBucketColor } from '../types/dataBucket';
import { getReadableAreaName, getUniqueAreaName } from '../utils/geocoding';

export const useCrimeBuckets = () => {
  const [buckets, setBuckets] = useState<Map<string, DataBucket>>(new Map());
  const [activeBucketId, setActiveBucketId] = useState<string | null>(null);
  const pausingBucketsRef = useRef<Set<string>>(new Set());

  // 새 버킷 생성 가능 여부 확인 (중복 영역만 체크)
  const canCreateBucket = useCallback((center: { latitude: number; longitude: number }, radiusKm: number): { 
    canCreate: boolean; 
    reason?: string;
    overlappingBucket?: DataBucket;
  } => {
    // 반경을 위도/경도 차이로 변환
    const latDelta = radiusKm / 111;
    const lngDelta = radiusKm / (111 * Math.cos(center.latitude * Math.PI / 180));

    const newBounds = {
      minLat: center.latitude - latDelta,
      maxLat: center.latitude + latDelta,
      minLng: center.longitude - lngDelta,
      maxLng: center.longitude + lngDelta
    };

    // 기존 버킷들과 겹치는지 확인 (로딩 상태 무관)
    for (const [_, bucket] of buckets) {
      if (checkBoundsOverlap(newBounds, bucket.bounds)) {
        return { 
          canCreate: false, 
          reason: `"${bucket.name}" 영역과 겹칩니다`,
          overlappingBucket: bucket
        };
      }
    }

    return { canCreate: true };
  }, [buckets]);

  // 새 버킷 생성 및 데이터 로드
  const createBucket = useCallback(async (
    city: string,
    center: { latitude: number; longitude: number },
    radiusKm: number,
    name?: string
  ): Promise<string | null> => {
    const validation = canCreateBucket(center, radiusKm);
    if (!validation.canCreate) {
      throw new Error(validation.reason);
    }

    const bucketId = uuidv4();
    const usedColors = Array.from(buckets.values()).map(b => b.color);
    const color = getNextBucketColor(usedColors);
    
    // 반경을 위도/경도 차이로 변환
    const latDelta = radiusKm / 111;
    const lngDelta = radiusKm / (111 * Math.cos(center.latitude * Math.PI / 180));

    const bounds = {
      minLat: center.latitude - latDelta,
      maxLat: center.latitude + latDelta,
      minLng: center.longitude - lngDelta,
      maxLng: center.longitude + lngDelta
    };

    // 지역명 자동 생성 (name이 제공되지 않은 경우)
    let bucketName = name;
    if (!bucketName) {
      try {
        const areaName = await getReadableAreaName(center.latitude, center.longitude, radiusKm, {
          includeDirection: true // 방향 정보 포함
        });
        const existingNames = Array.from(buckets.values()).map(b => b.name);
        bucketName = getUniqueAreaName(areaName, existingNames);
      } catch (error) {
        console.error('Failed to get area name:', error);
        // 폴백: 좌표 기반 이름
        const fallbackName = `${center.latitude.toFixed(3)}, ${center.longitude.toFixed(3)} (${radiusKm}km)`;
        const existingNames = Array.from(buckets.values()).map(b => b.name);
        bucketName = getUniqueAreaName(fallbackName, existingNames);
      }
    }
    
    const abortController = new AbortController();

    // 현재 로딩 중인 버킷이 있는지 확인
    const isAnyLoading = Array.from(buckets.values()).some(b => b.status === 'loading');
    const queuePosition = isAnyLoading ? Array.from(buckets.values()).filter(b => b.status === 'pending').length + 1 : undefined;

    const newBucket: DataBucket = {
      id: bucketId,
      name: bucketName,
      center,
      radiusKm,
      bounds,
      city,
      data: [],
      loadingProgress: {
        currentCount: 0,
        isEstimating: true,
        estimatedTotal: 0,
        currentPage: 0,
        status: isAnyLoading ? '대기 중...' : '검색 준비 중...'
      },
      status: isAnyLoading ? 'pending' : 'loading',
      createdAt: new Date(),
      color,
      abortController: isAnyLoading ? undefined : abortController,
      queuePosition
    };

    setBuckets(prev => new Map(prev).set(bucketId, newBucket));
    setActiveBucketId(bucketId);

    // 로딩 중인 버킷이 없으면 즉시 시작, 있으면 대기
    if (!isAnyLoading) {
      loadBucketData(bucketId, city, center, radiusKm, bounds, abortController.signal);
    }

    return bucketId;
  }, [buckets, canCreateBucket]);

  // 버킷 데이터 로드
  const loadBucketData = async (
    bucketId: string,
    city: string,
    center: { latitude: number; longitude: number },
    radiusKm: number,
    bounds: DataBucket['bounds'],
    signal: AbortSignal,
    resumeFrom?: { from: number; allData: Crime[] }
  ) => {
    try {
      // 진행 상태 업데이트 헬퍼
      const updateProgress = (updates: Partial<DataBucket['loadingProgress']>) => {
        setBuckets(prev => {
          const newBuckets = new Map(prev);
          const bucket = newBuckets.get(bucketId);
          if (bucket) {
            bucket.loadingProgress = { ...bucket.loadingProgress, ...updates };
          }
          return newBuckets;
        });
      };

      updateProgress({ status: '첫 번째 페이지 조회 중...' });

      // Pagination을 통해 모든 데이터 가져오기
      const allData: Crime[] = resumeFrom ? [...resumeFrom.allData] : [];
      let from = resumeFrom?.from || 0;
      const pageSize = 1000;
      let hasMore = true;
      
      if (resumeFrom) {
        console.log(`Resuming bucket ${bucketId} from page ${from} with ${allData.length} existing records`);
      }

      while (hasMore && !signal.aborted) {
        let pageData = null;
        let retryCount = 0;
        const maxRetries = 3;

        // 재시도 로직
        while (retryCount <= maxRetries && !signal.aborted) {
          try {
            const query = supabase
              .from('crimes')
              .select('*')
              .eq('city', city)
              .gte('latitude', bounds.minLat)
              .lte('latitude', bounds.maxLat)
              .gte('longitude', bounds.minLng)
              .lte('longitude', bounds.maxLng)
              .range(from, from + pageSize - 1);

            const { data, error } = await query;

            if (error) throw error;

            pageData = data;
            break;

          } catch (err) {
            retryCount++;
            if (signal.aborted) throw new Error('Cancelled');
            
            const waitTime = Math.pow(2, retryCount) * 1000;
            
            if (retryCount <= maxRetries) {
              console.warn(`Bucket ${bucketId}: Page ${from}-${from + pageSize - 1} failed (attempt ${retryCount}/${maxRetries + 1}), retrying in ${waitTime}ms...`);
              await new Promise(resolve => setTimeout(resolve, waitTime));
            } else {
              console.error(`Bucket ${bucketId}: Failed to fetch page after ${maxRetries + 1} attempts`);
              throw err;
            }
          }
        }

        if (signal.aborted) {
          // ref를 사용하여 일시정지인지 확인
          const isPausing = pausingBucketsRef.current.has(bucketId);
          console.log(`🚫 Signal aborted for bucket ${bucketId}, isPausing: ${isPausing}`);
          
          if (isPausing) {
            console.log(`⏸️ Processing pause for bucket ${bucketId} with ${allData.length} records`);
            // 일시정지 - 현재 진행 상황 저장
            setBuckets(prev => {
              const newBuckets = new Map(prev);
              const bucket = newBuckets.get(bucketId);
              if (bucket) {
                bucket.status = 'paused';
                bucket.pausedAt = { from, allData: [...allData] };
                bucket.loadingProgress.status = '일시정지됨';
                bucket.isPausing = false; // 플래그 리셋
                console.log(`✅ Bucket ${bucketId} set to paused status`);
              }
              return newBuckets;
            });
            // ref에서 제거
            pausingBucketsRef.current.delete(bucketId);
            throw new Error('Paused');
          } else {
            console.log(`❌ Bucket ${bucketId} cancelled (not paused)`);
            throw new Error('Cancelled');
          }
        }

        if (pageData && pageData.length > 0) {
          allData.push(...pageData);
          const currentPage = Math.floor(from / pageSize) + 1;
          
          // 진행 상황 업데이트
          if (currentPage === 1 && pageData.length === pageSize) {
            updateProgress({
              currentCount: allData.length,
              isEstimating: true,
              estimatedTotal: Math.min(allData.length * 3, 10000),
              currentPage,
              status: '데이터 조회 중...'
            });
          } else {
            const estimatedTotal = pageData.length < pageSize 
              ? allData.length 
              : Math.min(allData.length * 1.5, 10000);
              
            updateProgress({
              currentCount: allData.length,
              isEstimating: pageData.length === pageSize,
              estimatedTotal,
              currentPage,
              status: pageData.length < pageSize ? '데이터 처리 중...' : '데이터 조회 중...'
            });
          }
          
          if (pageData.length < pageSize) {
            hasMore = false;
          } else {
            from += pageSize;
            
            if (hasMore && !signal.aborted) {
              await new Promise(resolve => setTimeout(resolve, 1000));
            }
          }
        } else {
          hasMore = false;
        }

        if (allData.length >= 20000) {
          console.warn(`Bucket ${bucketId}: Reached maximum data limit (20,000 records)`);
          hasMore = false;
          
          // 제한 도달 플래그 설정
          setBuckets(prev => {
            const newBuckets = new Map(prev);
            const bucket = newBuckets.get(bucketId);
            if (bucket) {
              bucket.limitReached = true;
            }
            return newBuckets;
          });
        }
      }

      if (signal.aborted) {
        throw new Error('Cancelled');
      }

      updateProgress({ status: '데이터 필터링 중...' });

      // 반경 내 데이터 필터링
      const filteredCrimes = allData.filter(crime => {
        const distance = calculateDistance(
          center.latitude, center.longitude,
          crime.latitude, crime.longitude
        );
        return distance <= radiusKm;
      });

      // 최종 업데이트
      setBuckets(prev => {
        const newBuckets = new Map(prev);
        const bucket = newBuckets.get(bucketId);
        if (bucket) {
          bucket.data = filteredCrimes; // 반경 내 데이터
          bucket.rawData = allData; // bounding box 전체 데이터
          bucket.status = 'completed';
          bucket.loadingProgress = {
            currentCount: filteredCrimes.length,
            isEstimating: false,
            estimatedTotal: filteredCrimes.length,
            currentPage: Math.floor((allData.length - 1) / pageSize) + 1,
            status: '완료'
          };
          bucket.queuePosition = undefined;
        }
        return newBuckets;
      });

      console.log(`Bucket ${bucketId}: Fetched ${allData.length} crimes in bounding box, ${filteredCrimes.length} within ${radiusKm}km radius`);

    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to fetch crimes';
      
      console.log(`💥 Error in bucket ${bucketId}: ${errorMessage}, type: ${err?.constructor?.name}`);
      
      // ref를 사용하여 일시정지 확인
      const isPausing = pausingBucketsRef.current.has(bucketId);
      const isAbortError = err?.constructor?.name === 'AbortError' || errorMessage.includes('aborted');
      
      if (errorMessage === 'Paused') {
        console.log(`⏸️ Bucket ${bucketId} paused successfully`);
        return;
      } else if ((isAbortError || errorMessage === 'Cancelled') && isPausing) {
        console.log(`⏸️ AbortError detected during pause for bucket ${bucketId}`);
        setBuckets(prev => {
          const newBuckets = new Map(prev);
          const bucket = newBuckets.get(bucketId);
          if (bucket) {
            bucket.status = 'paused';
            bucket.pausedAt = { from: 0, allData: [] }; // 시작 시점이므로 빈 데이터
            bucket.loadingProgress.status = '일시정지됨';
            bucket.isPausing = false;
            bucket.queuePosition = undefined;
          }
          return newBuckets;
        });
        // ref에서 제거
        pausingBucketsRef.current.delete(bucketId);
        return;
      } else if (errorMessage === 'Cancelled' || isAbortError) {
        console.log(`❌ Bucket ${bucketId} cancelled`);
        setBuckets(prev => {
          const newBuckets = new Map(prev);
          const bucket = newBuckets.get(bucketId);
          if (bucket) {
            bucket.status = 'cancelled';
            bucket.loadingProgress.status = '취소됨';
            bucket.queuePosition = undefined;
          }
          return newBuckets;
        });
      } else {
        console.log(`🚨 Bucket ${bucketId} error: ${errorMessage}`);
        setBuckets(prev => {
          const newBuckets = new Map(prev);
          const bucket = newBuckets.get(bucketId);
          if (bucket) {
            bucket.status = 'error';
            bucket.error = errorMessage;
            bucket.loadingProgress.status = '오류 발생';
            bucket.queuePosition = undefined;
          }
          return newBuckets;
        });
      }
    }
  };

  // 버킷 삭제
  const deleteBucket = useCallback((bucketId: string) => {
    setBuckets(prev => {
      const newBuckets = new Map(prev);
      const bucket = newBuckets.get(bucketId);
      
      // 로딩 중이면 취소
      if (bucket?.abortController) {
        bucket.abortController.abort();
      }
      
      // ref에서 제거
      pausingBucketsRef.current.delete(bucketId);
      
      newBuckets.delete(bucketId);
      
      // 삭제된 버킷이 활성 버킷이었다면 다른 버킷을 활성화
      if (activeBucketId === bucketId) {
        const remainingBuckets = Array.from(newBuckets.keys());
        setActiveBucketId(remainingBuckets.length > 0 ? remainingBuckets[0] : null);
      }
      
      return newBuckets;
    });
    
  }, [activeBucketId]);

  // 버킷 로딩 일시정지
  const pauseBucketLoading = useCallback((bucketId: string) => {
    console.log(`🔄 Pausing bucket ${bucketId}`);
    setBuckets(prev => {
      const newBuckets = new Map(prev);
      const bucket = newBuckets.get(bucketId);
      if (bucket?.abortController && bucket.status === 'loading') {
        console.log(`⏸️ Setting isPausing flag and aborting for bucket ${bucketId}`);
        // ref에 일시정지 플래그 설정 (즉시 사용 가능)
        pausingBucketsRef.current.add(bucketId);
        bucket.isPausing = true; // 백업용 플래그
        bucket.abortController.abort();
      } else {
        console.log(`❌ Cannot pause bucket ${bucketId}: status=${bucket?.status}, hasController=${!!bucket?.abortController}`);
      }
      return newBuckets;
    });
  }, []);

  // 버킷 로딩 재개
  const resumeBucketLoading = useCallback((bucketId: string) => {
    const bucket = buckets.get(bucketId);
    if (!bucket || bucket.status !== 'paused' || !bucket.pausedAt) {
      return;
    }
    
    const isAnyLoading = Array.from(buckets.values()).some(b => b.status === 'loading');
    
    if (isAnyLoading) {
      // 다른 버킷이 로딩 중이면 pending 상태로 변경 (우선순위 최상단)
      setBuckets(prev => {
        const newBuckets = new Map(prev);
        const updatedBucket = newBuckets.get(bucketId);
        if (updatedBucket) {
          updatedBucket.status = 'pending';
          updatedBucket.createdAt = new Date(); // 우선순위를 위해 시간 업데이트
          updatedBucket.loadingProgress.status = '대기 중... (우선순위)';
          updatedBucket.queuePosition = 1; // 맨 앞으로
        }
        return newBuckets;
      });
    } else {
      // 로딩 중인 버킷이 없으면 즉시 재개
      const abortController = new AbortController();
      
      setBuckets(prev => {
        const newBuckets = new Map(prev);
        const updatedBucket = newBuckets.get(bucketId);
        if (updatedBucket) {
          updatedBucket.status = 'loading';
          updatedBucket.abortController = abortController;
          updatedBucket.loadingProgress.status = '로딩 재개 중...';
          updatedBucket.queuePosition = undefined;
        }
        return newBuckets;
      });

      // 중단된 지점부터 로딩 재개
      loadBucketData(
        bucketId, 
        bucket.city, 
        bucket.center, 
        bucket.radiusKm, 
        bucket.bounds, 
        abortController.signal,
        bucket.pausedAt
      );
    }
  }, [buckets]);

  // 버킷 이름 변경
  const renameBucket = useCallback((bucketId: string, newName: string) => {
    setBuckets(prev => {
      const newBuckets = new Map(prev);
      const bucket = newBuckets.get(bucketId);
      if (bucket) {
        bucket.name = newName;
      }
      return newBuckets;
    });
  }, []);

  // 더 작은 반경으로 재시도 (기존 버킷 대체)
  const retryWithSmallerRadius = useCallback(async (bucketId: string, customRadius?: number) => {
    const bucket = buckets.get(bucketId);
    if (!bucket || !bucket.limitReached) {
      return;
    }

    const newRadius = customRadius || Math.max(bucket.radiusKm - 0.1, 0.4); // 사용자 지정 또는 0.1km 감소, 최소 0.4km
    if (newRadius >= bucket.radiusKm) {
      console.warn('Cannot reduce radius further');
      return;
    }

    console.log(`Retrying bucket ${bucketId} with smaller radius: ${bucket.radiusKm}km → ${newRadius}km`);

    // 버킷 정보 저장
    const bucketInfo = {
      city: bucket.city,
      center: bucket.center,
      name: bucket.name.replace(/\s*\(\d+\.?\d*km\)$/, ''), // 기존 반경 표시 제거
      newRadius
    };

    // 기존 버킷 삭제 및 새 버킷 생성을 동시에 처리
    const newBucketId = uuidv4();
    const usedColorsExcludingCurrent = Array.from(buckets.values())
      .filter(b => b.id !== bucketId)
      .map(b => b.color);
    const color = getNextBucketColor(usedColorsExcludingCurrent);
    
    // 현재 로딩 중인 버킷이 있는지 확인 (삭제될 버킷 제외)
    const isAnyLoading = Array.from(buckets.values())
      .filter(b => b.id !== bucketId)
      .some(b => b.status === 'loading');
    const queuePosition = isAnyLoading ? Array.from(buckets.values()).filter(b => b.status === 'pending').length + 1 : undefined;
    
    // 새 반경으로 bounds 계산
    const latDelta = bucketInfo.newRadius / 111;
    const lngDelta = bucketInfo.newRadius / (111 * Math.cos(bucketInfo.center.latitude * Math.PI / 180));

    const newBounds = {
      minLat: bucketInfo.center.latitude - latDelta,
      maxLat: bucketInfo.center.latitude + latDelta,
      minLng: bucketInfo.center.longitude - lngDelta,
      maxLng: bucketInfo.center.longitude + lngDelta
    };

    const abortController = isAnyLoading ? undefined : new AbortController();

    const newBucket: DataBucket = {
      id: newBucketId,
      name: `${bucketInfo.name} (${bucketInfo.newRadius}km)`,
      center: bucketInfo.center,
      radiusKm: bucketInfo.newRadius,
      bounds: newBounds,
      city: bucketInfo.city,
      data: [],
      loadingProgress: {
        currentCount: 0,
        isEstimating: true,
        estimatedTotal: 0,
        currentPage: 0,
        status: isAnyLoading ? '대기 중...' : '검색 준비 중...'
      },
      status: isAnyLoading ? 'pending' : 'loading',
      createdAt: new Date(),
      color,
      abortController,
      queuePosition
    };

    // 기존 버킷 삭제 + 새 버킷 추가
    setBuckets(prev => {
      const newBuckets = new Map(prev);
      const bucketToDelete = newBuckets.get(bucketId);
      
      if (bucketToDelete?.abortController) {
        bucketToDelete.abortController.abort();
      }
      pausingBucketsRef.current.delete(bucketId);
      newBuckets.delete(bucketId);
      newBuckets.set(newBucketId, newBucket);
      
      return newBuckets;
    });

    // 새 버킷을 활성화
    setActiveBucketId(newBucketId);

    // 로딩 중인 버킷이 없으면 즉시 시작
    if (!isAnyLoading && abortController) {
      loadBucketData(
        newBucketId,
        bucketInfo.city,
        bucketInfo.center,
        bucketInfo.newRadius,
        newBounds,
        abortController.signal
      );
    }

  }, [buckets, activeBucketId, setActiveBucketId, createBucket]);

  // 모든 버킷의 데이터 합치기
  const getAllCrimesFromBuckets = useCallback((useRawData: boolean = false): Crime[] => {
    const allCrimes: Crime[] = [];
    
    // 주의: crime.id가 항상 null이므로 ID 기반 중복 제거는 사용할 수 없음
    // 대신 모든 완료된 버킷의 데이터를 단순히 합침
    // 실제 중복 제거가 필요한 경우, 위치+시간 기반 로직 구현 필요
    for (const bucket of buckets.values()) {
      if (bucket.status === 'completed') {
        const dataToUse = useRawData ? (bucket.rawData || bucket.data) : bucket.data;
        allCrimes.push(...dataToUse);
      }
    }
    
    const dataType = useRawData ? 'raw (bounding box)' : 'filtered (radius)';
    console.log(`📊 Combined ${allCrimes.length} ${dataType} crimes from ${buckets.size} buckets`);
    return allCrimes;
  }, [buckets]);

  // 로딩 큐 처리
  const processLoadingQueue = useCallback(() => {
    const currentBuckets = Array.from(buckets.values());
    const isAnyLoading = currentBuckets.some(b => b.status === 'loading');
    
    if (isAnyLoading) {
      // 이미 로딩 중인 버킷이 있으면 대기
      return;
    }
    
    // pending 상태인 버킷 중 가장 오래된 것 찾기
    const pendingBuckets = currentBuckets
      .filter(b => b.status === 'pending')
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    
    if (pendingBuckets.length > 0) {
      const nextBucket = pendingBuckets[0];
      const abortController = new AbortController();
      
      setBuckets(prev => {
        const newBuckets = new Map(prev);
        const bucket = newBuckets.get(nextBucket.id);
        if (bucket) {
          bucket.status = 'loading';
          bucket.abortController = abortController;
          bucket.loadingProgress.status = '로딩 시작...';
          bucket.queuePosition = undefined;
        }
        return newBuckets;
      });
      
      // 로딩 시작
      loadBucketData(
        nextBucket.id,
        nextBucket.city,
        nextBucket.center,
        nextBucket.radiusKm,
        nextBucket.bounds,
        abortController.signal
      );
    }
  }, [buckets]);

  // 큐 자동 처리 (buckets 상태 변경 시)
  React.useEffect(() => {
    const timer = setTimeout(() => {
      processLoadingQueue();
    }, 100);
    
    return () => clearTimeout(timer);
  }, [buckets, processLoadingQueue]);

  return {
    buckets: Array.from(buckets.values()),
    activeBucketId,
    setActiveBucketId,
    canCreateBucket,
    createBucket,
    deleteBucket,
    pauseBucketLoading,
    resumeBucketLoading,
    renameBucket,
    retryWithSmallerRadius,
    getAllCrimesFromBuckets
  };
};

// 두 점 사이의 거리 계산 (Haversine formula)
function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // 지구 반지름 (km)
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = 
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
    Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  return R * c;
}