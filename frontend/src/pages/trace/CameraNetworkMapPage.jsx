import { useEffect, useMemo, useState } from 'react';
import { Info, MapPin } from 'lucide-react';
import PageHeader from '../../components/PageHeader';
import StatusBadge from '../../components/StatusBadge';
import { authMediaUrl, traceApi } from '../../services/api';

const MARKER_COLORS = {
  incident_camera: { fill: '#EF4444', stroke: '#FCA5A5', label: 'Original Incident Camera' },
  candidate_sighting_camera: { fill: '#F59E0B', stroke: '#FCD34D', label: 'Candidate Sighting Camera' },
  registered_camera: { fill: '#2563EB', stroke: '#93C5FD', label: 'Registered Camera' },
};

export default function CameraNetworkMapPage() {
  const [cases, setCases] = useState([]);
  const [selectedCaseId, setSelectedCaseId] = useState('');
  const [cameraFilter, setCameraFilter] = useState('all');
  const [mapData, setMapData] = useState(null);
  const [selectedNode, setSelectedNode] = useState(null);

  useEffect(() => {
    traceApi
      .listCases()
      .then((res) => {
        setCases(res.data);
        if (res.data.length > 0) setSelectedCaseId(res.data[0].id);
      })
      .catch(() => setCases([]));
  }, []);

  useEffect(() => {
    if (!selectedCaseId) return;
    traceApi
      .getNetworkMap(selectedCaseId)
      .then((res) => {
        setMapData(res.data);
        setSelectedNode(res.data.cameras?.[0] || null);
      })
      .catch(() => setMapData(null));
  }, [selectedCaseId]);

  const visibleCameras = useMemo(() => {
    const list = mapData?.cameras || [];
    if (cameraFilter === 'all') return list;
    return list.filter((c) => c.camera_id === cameraFilter);
  }, [mapData, cameraFilter]);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="SECTION 02 · SPATIAL CAMERA TOPOLOGY"
        title="Camera Network Map"
        description={
          mapData?.disclaimer ||
          'Displays camera locations and associated candidate sightings only; does not infer physical travel routes.'
        }
        badges={
          mapData?.demo_environment ? (
            <StatusBadge status="demo" label="DEMO ENVIRONMENT — FICTIONAL ZONES" />
          ) : null
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={cameraFilter}
              onChange={(e) => setCameraFilter(e.target.value)}
              className="input-dark w-auto min-w-[170px] text-xs"
            >
              <option value="all">All Cameras</option>
              {(mapData?.cameras || []).map((c) => (
                <option key={c.camera_id} value={c.camera_id}>
                  {c.camera_id} ({c.location})
                </option>
              ))}
            </select>
            <select
              value={selectedCaseId}
              onChange={(e) => setSelectedCaseId(e.target.value)}
              className="input-dark w-auto min-w-[260px] text-xs"
            >
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.id} — {c.case_reference}
                </option>
              ))}
            </select>
          </div>
        }
      />

      <div className="panel p-3.5 flex items-center gap-2.5 text-xs text-[#94A3B8]">
        <Info className="w-4 h-4 text-[#60A5FA] shrink-0" />
        <span>
          Click any camera marker to inspect coordinates, live/demo status, and sightings scoped to{' '}
          <strong className="font-mono text-[#F8FAFC]">{selectedCaseId}</strong>.
        </span>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="panel p-5 xl:col-span-2 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-[#F8FAFC] flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#60A5FA]" />
              Interactive Zone &amp; Camera Map
            </h3>
            <div className="flex flex-wrap items-center gap-3 text-[11px]">
              {Object.entries(MARKER_COLORS).map(([k, cfg]) => (
                <span key={k} className="inline-flex items-center gap-1.5 text-[#94A3B8]">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: cfg.fill }} />
                  {cfg.label}
                </span>
              ))}
            </div>
          </div>

          <div className="aspect-video rounded-lg bg-[#05080F] border border-[#1E293B] relative overflow-hidden">
            {mapData?.demo_environment && (
              <div className="absolute top-3 left-3 z-10 px-2.5 py-1 rounded bg-indigo-950/90 border border-indigo-500/40 text-[11px] font-semibold text-indigo-200">
                DEMO ENVIRONMENT — FICTIONAL CAMERA LOCATIONS
              </div>
            )}
            <svg viewBox="0 0 100 100" className="w-full h-full">
              {[20, 40, 60, 80].map((v) => (
                <g key={v}>
                  <line x1={v} y1="0" x2={v} y2="100" stroke="#1E293B" strokeWidth="0.3" />
                  <line x1="0" y1={v} x2="100" y2={v} stroke="#1E293B" strokeWidth="0.3" />
                </g>
              ))}

              {visibleCameras.map((node) => {
                const cfg = MARKER_COLORS[node.marker_type] || MARKER_COLORS.registered_camera;
                const isSelected = selectedNode?.camera_id === node.camera_id;
                return (
                  <g
                    key={node.camera_id}
                    onClick={() => setSelectedNode(node)}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={node.map_x}
                      cy={node.map_y}
                      r={isSelected ? 4.4 : 3.2}
                      fill={cfg.fill}
                      stroke={cfg.stroke}
                      strokeWidth={isSelected ? 1.1 : 0.6}
                    />
                    <text
                      x={node.map_x}
                      y={node.map_y + 7.2}
                      textAnchor="middle"
                      fill="#F8FAFC"
                      fontSize="3.1"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {node.camera_id}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Camera Detail Side Panel */}
        <div className="panel p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#F8FAFC]">Camera Marker Details</h3>
          {!selectedNode ? (
            <p className="text-xs text-[#94A3B8]">Select a camera marker on the map to inspect sightings.</p>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="panel-secondary p-3.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[#60A5FA] font-semibold">{selectedNode.camera_id}</span>
                  <div className="flex items-center gap-1.5">
                    {selectedNode.demo_data && <StatusBadge status="demo" />}
                    <StatusBadge status={selectedNode.status} />
                  </div>
                </div>
                <div className="text-sm font-semibold text-[#F8FAFC]">{selectedNode.name}</div>
                <div className="text-[#94A3B8]">{selectedNode.location || 'No location'}</div>
                <div className="text-[11px] font-mono text-[#94A3B8]">
                  Map Coords: ({selectedNode.map_x}, {selectedNode.map_y})
                </div>
              </div>

              <div className="text-[11px] uppercase tracking-wider text-[#94A3B8]">
                Case Sightings on {selectedNode.camera_id} ({selectedNode.sightings_count})
              </div>

              {selectedNode.sightings?.length ? (
                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {selectedNode.sightings.map((s) => (
                    <div key={s.id} className="panel-secondary p-2.5 flex items-center gap-3">
                      <img
                        src={authMediaUrl(s.screenshot_url)}
                        alt={s.sighting_id}
                        className="w-16 h-12 object-cover rounded bg-black border border-[#1E293B]"
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="font-mono text-[#F8FAFC]">
                          {Math.round(s.similarity_score * 100)}% similarity
                        </div>
                        <div className="text-[10px] text-[#94A3B8]">
                          {new Date(s.sighting_timestamp).toLocaleString()}
                        </div>
                        <StatusBadge status={s.verification_status} />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[#94A3B8]">No candidate sightings linked to this camera in this case.</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
