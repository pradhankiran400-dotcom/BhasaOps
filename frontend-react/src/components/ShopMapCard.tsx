import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Compass, MapPin, RefreshCw, WifiOff } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Circle, MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet'

interface Props {
  lat: number
  lng: number
  radiusKm: number
  shopName: string
  cityArea: string
  onSelectCoords: (lat: number, lng: number) => void
}

function RecenterOnChange({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap()
  const prevRef = useRef<{ lat: number; lng: number }>({ lat, lng })

  useEffect(() => {
    if (
      Math.abs(prevRef.current.lat - lat) > 0.0001 ||
      Math.abs(prevRef.current.lng - lng) > 0.0001
    ) {
      prevRef.current = { lat, lng }
      map.flyTo([lat, lng], Math.max(map.getZoom(), 13), { duration: 0.45 })
    }
  }, [lat, lng, map])

  return null
}

function MapClickHandler({ onSelectCoords }: { onSelectCoords: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      onSelectCoords(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6)))
    },
  })
  return null
}

export function ShopMapCard({ lat, lng, radiusKm, shopName, cityArea, onSelectCoords }: Props) {
  const [tileFailed, setTileFailed] = useState(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  )
  const tileErrorsRef = useRef(0)

  useEffect(() => {
    const onOffline = () => setTileFailed(true)
    const onOnline = () => {
      tileErrorsRef.current = 0
      setTileFailed(false)
    }
    window.addEventListener('offline', onOffline)
    window.addEventListener('online', onOnline)
    return () => {
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('online', onOnline)
    }
  }, [])

  // Custom CSS divIcon avoids missing default Leaflet marker PNG assets in Vite builds
  const pinIcon = useMemo(
    () =>
      L.divIcon({
        className: 'bhashaops-map-pin',
        html: `<div style="width:18px;height:18px;border-radius:9999px;background:var(--accent,#10B981);border:3px solid #09090B;box-shadow:0 0 0 2px rgba(250,250,250,0.85);"></div>`,
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      }),
    [],
  )

  if (tileFailed) {
    return (
      <div className="flex h-64 flex-col justify-between rounded-xl border border-[#27272A] bg-[#09090B] p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2 text-[12.5px] font-medium text-[#FAFAFA]">
            <WifiOff size={14} className="text-[#A1A1AA]" />
            <span>Map tiles offline — Coordinate Selector</span>
          </div>
          <button
            type="button"
            onClick={() => {
              tileErrorsRef.current = 0
              setTileFailed(false)
            }}
            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#27272A] bg-[#111113] px-2 py-1 text-[11px] text-[#A1A1AA] hover:text-[#FAFAFA]"
          >
            <RefreshCw size={11} />
            Retry Map
          </button>
        </div>

        <div className="my-auto flex flex-col items-center justify-center gap-2 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[rgba(var(--accent-rgb),0.4)] bg-[rgba(var(--accent-rgb),0.12)] text-[var(--accent)]">
            <MapPin size={18} />
          </div>
          <div className="text-[13px] font-semibold text-[#FAFAFA]">{shopName || 'Your Dukan'}</div>
          <div className="text-[12px] text-[#A1A1AA]">{cityArea || 'Location pin'}</div>
          <div className="rounded-md border border-[#27272A] bg-[#111113] px-3 py-1 font-mono text-[11.5px] text-[#FAFAFA]">
            {lat.toFixed(5)}, {lng.toFixed(5)} · {radiusKm} km radius
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {[
            { label: 'North +0.01°', dLat: 0.01, dLng: 0 },
            { label: 'South -0.01°', dLat: -0.01, dLng: 0 },
            { label: 'East +0.01°', dLat: 0, dLng: 0.01 },
            { label: 'West -0.01°', dLat: 0, dLng: -0.01 },
          ].map((btn) => (
            <button
              key={btn.label}
              type="button"
              onClick={() =>
                onSelectCoords(Number((lat + btn.dLat).toFixed(6)), Number((lng + btn.dLng).toFixed(6)))
              }
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#27272A] bg-[#111113] px-2 py-1 font-mono text-[10.5px] text-[#A1A1AA] hover:border-[#3F3F46] hover:text-[#FAFAFA]"
            >
              <Compass size={10} />
              {btn.label}
            </button>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="relative h-64 w-full overflow-hidden rounded-xl border border-[#27272A] bg-[#09090B]">
      <MapContainer
        center={[lat, lng]}
        zoom={13}
        scrollWheelZoom={false}
        className="h-full w-full z-0"
        style={{ background: '#09090B' }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          eventHandlers={{
            tileerror: () => {
              tileErrorsRef.current += 1
              if (tileErrorsRef.current >= 4) {
                setTileFailed(true)
              }
            },
          }}
        />
        <RecenterOnChange lat={lat} lng={lng} />
        <MapClickHandler onSelectCoords={onSelectCoords} />
        <Circle
          center={[lat, lng]}
          radius={radiusKm * 1000}
          pathOptions={{
            color: '#10B981',
            fillColor: '#10B981',
            fillOpacity: 0.12,
            weight: 1.5,
          }}
        />
        <Marker
          position={[lat, lng]}
          icon={pinIcon}
          draggable
          eventHandlers={{
            dragend: (e) => {
              const pos = (e.target as L.Marker).getLatLng()
              onSelectCoords(Number(pos.lat.toFixed(6)), Number(pos.lng.toFixed(6)))
            },
          }}
        />
      </MapContainer>

      <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-[400] rounded-md border border-[#27272A] bg-[#09090B]/90 px-2.5 py-1 font-mono text-[10.5px] text-[#FAFAFA]">
        Click map or drag pin · {lat.toFixed(4)}, {lng.toFixed(4)} ({radiusKm} km)
      </div>
    </div>
  )
}
