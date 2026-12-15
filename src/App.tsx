import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  Lock,
  LogOut,
  ChevronDown,
  ChevronRight,
  X,
  Check,
  GitBranch,
  Heart,
  Navigation,
} from 'lucide-react';
import { PersonNode } from './types';
import {
  NODE_HEIGHT,
  addChildNode,
  countMembers,
  deleteNode,
  findNodeInfo,
  flattenNodes,
  layoutTree,
  renameNode,
  setSpouseLink,
} from './treeLayout';

type ModalState =
  | { type: 'none' }
  | { type: 'login' }
  | { type: 'add'; parentId: string; parentName: string }
  | { type: 'edit'; nodeId: string; currentName: string }
  | { type: 'delete'; nodeId: string; nodeName: string }
  | {
      type: 'spouse';
      nodeId: string;
      nodeName: string;
      currentSpouseId?: string;
      currentSpouseName?: string;
    };

function collectParentIds(node: PersonNode): string[] {
  if (!node.children || node.children.length === 0) return [];
  return [
    node.id,
    ...node.children.flatMap((c) => collectParentIds(c)),
  ];
}

export default function App() {
  const [tree, setTree] = useState<PersonNode | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);

  const [password, setPassword] = useState<string>(() => {
    try {
      return localStorage.getItem('khandan_admin_pw') || '';
    } catch {
      return '';
    }
  });
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem('khandan_admin_pw'));
    } catch {
      return false;
    }
  });

  const [modal, setModal] = useState<ModalState>({ type: 'none' });
  const [inputVal, setInputVal] = useState('');
  const [spouseSelectId, setSpouseSelectId] = useState('');
  const [spouseCustomName, setSpouseCustomName] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [loginError, setLoginError] = useState('');

  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);

  // Pan & Zoom state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const activePointers = useRef<Map<number, { x: number; y: number }>>(new Map());
  const panStart = useRef({ x: 0, y: 0 });
  const pinchStart = useRef<{ dist: number; zoom: number } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Load tree on mount
  useEffect(() => {
    fetch('/api/tree')
      .then((r) => r.json())
      .then((data: PersonNode) => {
        setTree(data);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  const layout = useMemo(() => {
    if (!tree) return null;
    return layoutTree(tree, collapsedIds);
  }, [tree, collapsedIds]);

  const totalMembers = useMemo(() => (tree ? countMembers(tree) : 0), [tree]);
  const allParentIds = useMemo(() => (tree ? collectParentIds(tree) : []), [tree]);
  const allFlatMembers = useMemo(() => (tree ? flattenNodes(tree) : []), [tree]);
  const isAllExpanded = collapsedIds.size === 0;

  const selectedInfo = useMemo(() => {
    if (!tree || !selectedId) return null;
    return findNodeInfo(tree, selectedId);
  }, [tree, selectedId]);

  const spouseInfo = useMemo(() => {
    if (!tree || !selectedInfo?.node.spouseId) return null;
    return findNodeInfo(tree, selectedInfo.node.spouseId);
  }, [tree, selectedInfo]);

  function clampPan(
    candidate: { x: number; y: number },
    targetZoom: number,
    treeW: number,
    treeH: number
  ) {
    if (!containerRef.current) return candidate;
    const rect = containerRef.current.getBoundingClientRect();
    const scaledW = treeW * targetZoom;
    const scaledH = treeH * targetZoom;
    const pad = 24;

    let x = candidate.x;
    if (scaledW <= rect.width) {
      x = (rect.width - scaledW) / 2;
    } else {
      const minX = rect.width - scaledW - pad;
      const maxX = pad;
      x = Math.min(maxX, Math.max(minX, x));
    }

    let y = candidate.y;
    if (scaledH <= rect.height) {
      y = Math.max(pad, (rect.height - scaledH) / 2);
    } else {
      const minY = rect.height - scaledH - pad;
      const maxY = pad;
      y = Math.min(maxY, Math.max(minY, y));
    }

    return { x, y };
  }

  // Re-clamp pan whenever layout or zoom changes
  useEffect(() => {
    if (!layout) return;
    setPan((prev) => clampPan(prev, zoom, layout.width, layout.height));
  }, [layout, zoom]);

  // Center tree on first load
  const didInitialCenter = useRef(false);
  useEffect(() => {
    if (!layout || didInitialCenter.current || !containerRef.current) return;
    didInitialCenter.current = true;
    fitToScreen(layout.width, layout.height);
  }, [layout]);

  function fitToScreen(treeW: number, treeH: number) {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const pad = 40;
    const scaleX = (rect.width - pad * 2) / treeW;
    const scaleY = (rect.height - pad * 2) / treeH;
    const nextZoom = Math.min(1.05, Math.max(0.35, Math.min(scaleX, scaleY)));
    const nextX = (rect.width - treeW * nextZoom) / 2;
    const nextY = Math.max(24, (rect.height - treeH * nextZoom) / 2);
    setZoom(nextZoom);
    setPan({ x: nextX, y: nextY });
  }

  function jumpToPerson(targetId: string) {
    if (!tree || !containerRef.current) return;
    const info = findNodeInfo(tree, targetId);
    if (!info) return;

    // Expand all ancestors of targetId so it's visible
    const nextCollapsed = new Set(collapsedIds);
    for (const ancId of info.ancestors) {
      nextCollapsed.delete(ancId);
    }
    setCollapsedIds(nextCollapsed);

    // Compute layout with expanded path and center on target node
    const nextLayout = layoutTree(tree, nextCollapsed);
    const pos = nextLayout.nodes.find((n) => n.node.id === targetId);
    if (pos) {
      const rect = containerRef.current.getBoundingClientRect();
      const targetCenterX = (pos.x + pos.width / 2) * zoom;
      const targetCenterY = (pos.y + NODE_HEIGHT / 2) * zoom;
      setPan(
        clampPan(
          {
            x: rect.width / 2 - targetCenterX,
            y: rect.height / 2 - targetCenterY,
          },
          zoom,
          nextLayout.width,
          nextLayout.height
        )
      );
    }

    setSelectedId(targetId);
    setHighlightId(targetId);
    setTimeout(() => {
      setHighlightId((cur) => (cur === targetId ? null : cur));
    }, 2400);
  }

  function handleToggleAll() {
    if (!tree) return;
    if (isAllExpanded) {
      const next = new Set(allParentIds);
      setCollapsedIds(next);
      const nextLayout = layoutTree(tree, next);
      fitToScreen(nextLayout.width, nextLayout.height);
    } else {
      const next = new Set<string>();
      setCollapsedIds(next);
      const nextLayout = layoutTree(tree, next);
      fitToScreen(nextLayout.width, nextLayout.height);
    }
  }

  async function saveTree(updated: PersonNode) {
    setTree(updated);
    setSaving(true);
    setSaveStatus(null);
    try {
      const res = await fetch('/api/tree', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-password': password,
        },
        body: JSON.stringify(updated),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setSaveStatus(err.error || 'محفوظ کرنے میں مسئلہ');
      } else {
        setSaveStatus('محفوظ ہو گیا');
        setTimeout(() => setSaveStatus(null), 2200);
      }
    } catch {
      setSaveStatus('نیٹ ورک کا مسئلہ');
    } finally {
      setSaving(false);
    }
  }

  async function handleLoginSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoginError('');
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: loginPass }),
      });
      if (res.ok) {
        setPassword(loginPass);
        setIsLoggedIn(true);
        try {
          localStorage.setItem('khandan_admin_pw', loginPass);
        } catch {
          // ignore storage errors
        }
        setLoginPass('');
        setModal({ type: 'none' });
      } else {
        setLoginError('غلط پاسورڈ، دوبارہ کوشش کریں');
      }
    } catch {
      setLoginError('سرور سے رابطہ نہیں ہو سکا');
    }
  }

  function handleLogout() {
    setIsLoggedIn(false);
    setPassword('');
    try {
      localStorage.removeItem('khandan_admin_pw');
    } catch {
      // ignore storage errors
    }
  }

  function toggleCollapse(id: string) {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleAddSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!tree || modal.type !== 'add' || !inputVal.trim()) return;
    const updated = addChildNode(tree, modal.parentId, inputVal);
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      next.delete(modal.parentId);
      return next;
    });
    setModal({ type: 'none' });
    setInputVal('');
    saveTree(updated);
  }

  function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!tree || modal.type !== 'edit' || !inputVal.trim()) return;
    const updated = renameNode(tree, modal.nodeId, inputVal);
    setModal({ type: 'none' });
    setInputVal('');
    saveTree(updated);
  }

  function handleSpouseSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!tree || modal.type !== 'spouse') return;
    const updated = setSpouseLink(
      tree,
      modal.nodeId,
      spouseSelectId || undefined,
      spouseCustomName || undefined
    );
    setModal({ type: 'none' });
    saveTree(updated);
  }

  function handleDeleteConfirm() {
    if (!tree || modal.type !== 'delete') return;
    if (selectedId === modal.nodeId) setSelectedId(null);
    const updated = deleteNode(tree, modal.nodeId);
    setModal({ type: 'none' });
    saveTree(updated);
  }

  // Pan & Pinch-Zoom handlers
  function onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if ((e.target as HTMLElement).closest('button, input, select, .person-card, .side-drawer')) {
      return;
    }
    activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);

    if (activePointers.current.size === 1) {
      panStart.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
      pinchStart.current = null;
    } else if (activePointers.current.size === 2) {
      const pts = Array.from(activePointers.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStart.current = { dist, zoom };
    }
  }

  function onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!activePointers.current.has(e.pointerId)) return;
    activePointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.current.size === 1 && !pinchStart.current && layout) {
      const next = {
        x: e.clientX - panStart.current.x,
        y: e.clientY - panStart.current.y,
      };
      setPan(clampPan(next, zoom, layout.width, layout.height));
    } else if (activePointers.current.size === 2 && pinchStart.current) {
      const pts = Array.from(activePointers.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (pinchStart.current.dist > 0) {
        const nextZoom = Math.min(
          2.2,
          Math.max(0.25, +(pinchStart.current.zoom * (dist / pinchStart.current.dist)).toFixed(2))
        );
        setZoom(nextZoom);
      }
    }
  }

  function onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    activePointers.current.delete(e.pointerId);
    if (activePointers.current.size < 2) {
      pinchStart.current = null;
    }
    if (activePointers.current.size === 1) {
      const remaining = Array.from(activePointers.current.values())[0];
      panStart.current = { x: remaining.x - pan.x, y: remaining.y - pan.y };
    }
  }

  function onWheel(e: React.WheelEvent<HTMLDivElement>) {
    e.preventDefault();
    if (!layout) return;
    if (e.ctrlKey) {
      const factor = e.deltaY < 0 ? 1.08 : 0.92;
      setZoom((z) => Math.min(2.2, Math.max(0.25, +(z * factor).toFixed(2))));
    } else {
      setPan((p) =>
        clampPan(
          { x: p.x - e.deltaX, y: p.y - e.deltaY },
          zoom,
          layout.width,
          layout.height
        )
      );
    }
  }

  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* Top Bar */}
      <header
        style={{
          height: 58,
          backgroundColor: 'rgba(255,255,255,0.92)',
          backdropFilter: 'blur(8px)',
          borderBottom: '1px solid #e2e8f0',
          padding: '0 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          zIndex: 20,
          gap: 8,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div
            className="urdu-text"
            style={{
              padding: '5px 14px',
              borderRadius: 10,
              background: 'linear-gradient(135deg, #059669, #0d9488)',
              color: '#fff',
              fontWeight: 700,
              fontSize: 17,
              lineHeight: 1.35,
              boxShadow: '0 2px 8px rgba(5, 150, 105, 0.25)',
            }}
          >
            خاندان ٹری
          </div>
          <span
            style={{
              fontSize: 11,
              padding: '2px 8px',
              borderRadius: 999,
              backgroundColor: '#f1f5f9',
              color: '#475569',
              fontWeight: 600,
              whiteSpace: 'nowrap',
            }}
          >
            {totalMembers} افراد
          </span>
        </div>

        {/* Right Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {saving && (
            <span className="urdu-text" style={{ fontSize: 12, color: '#64748b' }}>
              محفوظ ہو رہا ہے...
            </span>
          )}
          {!saving && saveStatus && (
            <span
              className="urdu-text"
              style={{
                fontSize: 12,
                color: '#059669',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <Check size={13} /> {saveStatus}
            </span>
          )}

          {tree && (
            <button
              onClick={handleToggleAll}
              className="urdu-text"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '6px 11px',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                backgroundColor: isAllExpanded ? '#f8fafc' : '#ecfdf5',
                color: isAllExpanded ? '#334155' : '#065f46',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              <GitBranch size={14} />
              {isAllExpanded ? 'صرف پہلا' : 'سب دکھائیں'}
            </button>
          )}

          {!isLoggedIn ? (
            <button
              onClick={() => {
                setLoginError('');
                setLoginPass('');
                setModal({ type: 'login' });
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '7px 13px',
                borderRadius: 8,
                border: 'none',
                backgroundColor: '#0f172a',
                color: '#fff',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <Lock size={14} />
              Login
            </button>
          ) : (
            <button
              onClick={handleLogout}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '7px 12px',
                borderRadius: 8,
                border: '1px solid #cbd5e1',
                backgroundColor: '#fff',
                color: '#0f172a',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <LogOut size={14} />
              Logout
            </button>
          )}
        </div>
      </header>

      {/* Canvas */}
      <div
        ref={containerRef}
        className="canvas-dots"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
        style={{
          flex: 1,
          position: 'relative',
          overflow: 'hidden',
          cursor: 'grab',
          touchAction: 'none',
        }}
      >
        {loading && (
          <div
            className="urdu-text"
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: 18,
              color: '#64748b',
            }}
          >
            لوڈ ہو رہا ہے...
          </div>
        )}

        {layout && (
          <div
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: '0 0',
              position: 'absolute',
              top: 0,
              left: 0,
              width: layout.width,
              height: layout.height,
            }}
          >
            {/* SVG Connectors */}
            <svg
              width={layout.width}
              height={layout.height}
              style={{ position: 'absolute', top: 0, left: 0, pointerEvents: 'none' }}
            >
              {layout.nodes.map((item) => {
                if (item.parentX === undefined || item.parentY === undefined) return null;
                const startX = item.parentX;
                const startY = item.parentY;
                const endX = item.x + item.width / 2;
                const endY = item.y;
                const midY = (startY + endY) / 2;
                const d = `M ${startX} ${startY} C ${startX} ${midY}, ${endX} ${midY}, ${endX} ${endY}`;
                return (
                  <path
                    key={`edge-${item.node.id}`}
                    className="tree-edge"
                    pathLength={1}
                    d={d}
                    fill="none"
                    stroke="#94a3b8"
                    strokeWidth={2}
                  />
                );
              })}
            </svg>

            {/* Person Cards */}
            {layout.nodes.map((item) => {
              const isRoot = item.node.id === tree?.id;
              const isHighlighted = item.node.id === highlightId;
              const isSelected = item.node.id === selectedId;
              const hasSpouse = Boolean(item.node.spouseId || item.node.spouseName);
              const childCount = item.node.children?.length || 0;

              let cardClass = 'person-card';
              if (isRoot) cardClass += ' root-card';
              if (isHighlighted) cardClass += ' highlight-card';

              return (
                <div
                  key={item.node.id}
                  className={cardClass}
                  onClick={() => setSelectedId(item.node.id)}
                  style={{
                    position: 'absolute',
                    left: item.x,
                    top: item.y,
                    width: item.width,
                    height: NODE_HEIGHT,
                    backgroundColor: isHighlighted
                      ? '#fef3c7'
                      : isRoot
                        ? '#ecfdf5'
                        : '#ffffff',
                    border: isHighlighted
                      ? '2.5px solid #d97706'
                      : isSelected
                        ? '2px solid #0284c7'
                        : isRoot
                          ? '2px solid #059669'
                          : '1.5px solid #cbd5e1',
                    borderRadius: 12,
                    boxShadow: '0 4px 14px rgba(15, 23, 42, 0.06)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '0 14px',
                    userSelect: 'none',
                    cursor: 'pointer',
                  }}
                >
                  <span
                    className="urdu-text"
                    style={{
                      fontSize: 17,
                      fontWeight: isRoot ? 700 : 600,
                      color: isRoot ? '#065f46' : '#0f172a',
                      textAlign: 'center',
                      whiteSpace: 'nowrap',
                      width: '100%',
                    }}
                    title={item.node.name}
                  >
                    {item.node.name}
                  </span>

                  {/* Subtle Married Indicator */}
                  {hasSpouse && (
                    <span
                      title="شادی شدہ"
                      style={{
                        position: 'absolute',
                        top: -9,
                        left: 10,
                        width: 20,
                        height: 20,
                        borderRadius: 999,
                        backgroundColor: '#fdf2f8',
                        border: '1px solid #fbcfe8',
                        color: '#db2777',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Heart size={11} fill="#db2777" />
                    </span>
                  )}

                  {/* Edit Mode Action Buttons */}
                  {isLoggedIn && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        position: 'absolute',
                        top: -13,
                        right: 8,
                        display: 'flex',
                        gap: 4,
                      }}
                    >
                      <button
                        onClick={() => {
                          setInputVal('');
                          setModal({
                            type: 'add',
                            parentId: item.node.id,
                            parentName: item.node.name,
                          });
                        }}
                        title="اولاد شامل کریں"
                        style={{
                          ...cardActionBtn,
                          backgroundColor: '#059669',
                          color: '#fff',
                        }}
                      >
                        <Plus size={13} />
                      </button>
                      <button
                        onClick={() => {
                          setInputVal(item.node.name);
                          setModal({
                            type: 'edit',
                            nodeId: item.node.id,
                            currentName: item.node.name,
                          });
                        }}
                        title="نام تبدیل کریں"
                        style={{
                          ...cardActionBtn,
                          backgroundColor: '#0284c7',
                          color: '#fff',
                        }}
                      >
                        <Pencil size={12} />
                      </button>
                      {!isRoot && (
                        <button
                          onClick={() =>
                            setModal({
                              type: 'delete',
                              nodeId: item.node.id,
                              nodeName: item.node.name,
                            })
                          }
                          title="حذف کریں"
                          style={{
                            ...cardActionBtn,
                            backgroundColor: '#e11d48',
                            color: '#fff',
                          }}
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  )}

                  {/* Collapse / Expand Pill */}
                  {childCount > 0 && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleCollapse(item.node.id);
                      }}
                      style={{
                        position: 'absolute',
                        bottom: -11,
                        left: '50%',
                        transform: 'translateX(-50%)',
                        height: 20,
                        padding: '0 7px',
                        borderRadius: 999,
                        border: '1px solid #cbd5e1',
                        backgroundColor: '#fff',
                        color: '#475569',
                        fontSize: 11,
                        fontWeight: 600,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 2,
                        cursor: 'pointer',
                        boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
                      }}
                    >
                      {item.collapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                      {childCount}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Side Details Drawer */}
        {selectedInfo && (
          <aside
            className="side-drawer"
            style={{
              position: 'absolute',
              top: 14,
              right: 14,
              width: 'min(320px, calc(100% - 28px))',
              backgroundColor: 'rgba(255, 255, 255, 0.97)',
              backdropFilter: 'blur(10px)',
              borderRadius: 16,
              border: '1px solid #e2e8f0',
              boxShadow: '0 16px 36px rgba(15, 23, 42, 0.14)',
              padding: 18,
              zIndex: 30,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span
                className="urdu-text"
                style={{ fontSize: 12, fontWeight: 600, color: '#64748b' }}
              >
                تفصیلات
              </span>
              <button
                onClick={() => setSelectedId(null)}
                style={closeBtnStyle}
                title="بند کریں"
              >
                <X size={18} />
              </button>
            </div>

            <h2
              className="urdu-text"
              style={{
                margin: '6px 0 12px',
                fontSize: 22,
                fontWeight: 700,
                color: '#0f172a',
              }}
            >
              {selectedInfo.node.name}
            </h2>

            {/* Parent Info */}
            {selectedInfo.parent && (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  marginBottom: 10,
                }}
              >
                <div className="urdu-text" style={{ fontSize: 12, color: '#64748b' }}>
                  والد / والدہ
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginTop: 4,
                  }}
                >
                  <button
                    onClick={() => jumpToPerson(selectedInfo.parent!.id)}
                    style={jumpBtnStyle}
                    title="ٹری میں دیکھیں"
                  >
                    <Navigation size={13} />
                    دیکھیں
                  </button>
                  <span className="urdu-text" style={{ fontSize: 16, fontWeight: 600 }}>
                    {selectedInfo.parent.name}
                  </span>
                </div>
              </div>
            )}

            {/* Spouse / Shaadi Info */}
            <div
              style={{
                padding: '12px',
                borderRadius: 10,
                backgroundColor: '#fdf2f8',
                border: '1px solid #fbcfe8',
                marginBottom: 12,
              }}
            >
              <div
                className="urdu-text"
                style={{
                  fontSize: 12,
                  color: '#be185d',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  gap: 5,
                  fontWeight: 600,
                }}
              >
                <span>شریکِ حیات (شادی)</span>
                <Heart size={13} fill="#be185d" />
              </div>

              {spouseInfo ? (
                <div style={{ marginTop: 8 }}>
                  <div className="urdu-text" style={{ fontSize: 17, fontWeight: 700, color: '#831843' }}>
                    {spouseInfo.node.name}
                  </div>
                  {spouseInfo.parent && (
                    <div className="urdu-text" style={{ fontSize: 13, color: '#9d174d', marginTop: 2 }}>
                      والد/والدہ: <strong>{spouseInfo.parent.name}</strong>
                    </div>
                  )}
                  <div style={{ display: 'flex', gap: 6, marginTop: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                    <button
                      onClick={() => jumpToPerson(spouseInfo.node.id)}
                      className="urdu-text"
                      style={{
                        ...jumpBtnStyle,
                        backgroundColor: '#db2777',
                        color: '#fff',
                        borderColor: '#db2777',
                      }}
                    >
                      <Navigation size={12} />
                      {spouseInfo.node.name} کو دیکھیں
                    </button>
                    {spouseInfo.parent && (
                      <button
                        onClick={() => jumpToPerson(spouseInfo.parent!.id)}
                        className="urdu-text"
                        style={jumpBtnStyle}
                      >
                        <Navigation size={12} />
                        {spouseInfo.parent.name} کو دیکھیں
                      </button>
                    )}
                  </div>
                </div>
              ) : selectedInfo.node.spouseName ? (
                <div className="urdu-text" style={{ fontSize: 16, fontWeight: 600, color: '#831843', marginTop: 6 }}>
                  {selectedInfo.node.spouseName}
                </div>
              ) : (
                <div className="urdu-text" style={{ fontSize: 13, color: '#9d174d', marginTop: 6 }}>
                  ابھی کوئی شادی درج نہیں ہے
                </div>
              )}
            </div>

            {/* Edit Spouse Button in Admin Mode */}
            {isLoggedIn && (
              <button
                onClick={() => {
                  setSpouseSelectId(selectedInfo.node.spouseId || '');
                  setSpouseCustomName(selectedInfo.node.spouseName || '');
                  setModal({
                    type: 'spouse',
                    nodeId: selectedInfo.node.id,
                    nodeName: selectedInfo.node.name,
                    currentSpouseId: selectedInfo.node.spouseId,
                    currentSpouseName: selectedInfo.node.spouseName,
                  });
                }}
                className="urdu-text"
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: 9,
                  border: 'none',
                  backgroundColor: '#0f172a',
                  color: '#fff',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                <Heart size={14} />
                شادی شامل / تبدیل کریں
              </button>
            )}
          </aside>
        )}
      </div>

      {/* Modals */}
      {modal.type !== 'none' && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 50,
            padding: 16,
          }}
          onClick={() => setModal({ type: 'none' })}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 370,
              backgroundColor: '#fff',
              borderRadius: 14,
              padding: 20,
              boxShadow: '0 20px 40px rgba(15, 23, 42, 0.2)',
            }}
          >
            {/* Login Modal */}
            {modal.type === 'login' && (
              <form onSubmit={handleLoginSubmit}>
                <div style={modalHeaderStyle}>
                  <span style={{ fontWeight: 700, fontSize: 16 }}>Admin Login</span>
                  <button type="button" onClick={() => setModal({ type: 'none' })} style={closeBtnStyle}>
                    <X size={18} />
                  </button>
                </div>
                <p className="urdu-text" style={{ fontSize: 14, color: '#475569', marginTop: 4, marginBottom: 14 }}>
                  ایڈٹ کرنے کے لیے پاسورڈ درج کریں
                </p>
                <input
                  type="password"
                  autoFocus
                  placeholder="Password"
                  value={loginPass}
                  onChange={(e) => setLoginPass(e.target.value)}
                  style={inputStyle}
                />
                {loginError && (
                  <p className="urdu-text" style={{ color: '#e11d48', fontSize: 13, marginTop: 8, marginBottom: 0 }}>
                    {loginError}
                  </p>
                )}
                <button type="submit" style={{ ...primaryBtnStyle, marginTop: 14, width: '100%' }}>
                  Login
                </button>
              </form>
            )}

            {/* Add Child Modal */}
            {modal.type === 'add' && (
              <form onSubmit={handleAddSubmit}>
                <div style={modalHeaderStyle}>
                  <span className="urdu-text" style={{ fontWeight: 700, fontSize: 17 }}>
                    نیا فرد شامل کریں
                  </span>
                  <button type="button" onClick={() => setModal({ type: 'none' })} style={closeBtnStyle}>
                    <X size={18} />
                  </button>
                </div>
                <p className="urdu-text" style={{ fontSize: 14, color: '#475569', marginTop: 4, marginBottom: 12 }}>
                  والد/والدہ: <strong>{modal.parentName}</strong>
                </p>
                <input
                  type="text"
                  autoFocus
                  className="urdu-text"
                  placeholder="اردو میں نام لکھیں..."
                  value={inputVal}
                  onChange={(e) => setInputVal(e.target.value)}
                  style={inputStyle}
                />
                <button type="submit" style={{ ...primaryBtnStyle, marginTop: 14, width: '100%' }}>
                  شامل کریں
                </button>
              </form>
            )}

            {/* Edit Name Modal */}
            {modal.type === 'edit' && (
              <form onSubmit={handleEditSubmit}>
                <div style={modalHeaderStyle}>
                  <span className="urdu-text" style={{ fontWeight: 700, fontSize: 17 }}>
                    نام تبدیل کریں
                  </span>
                  <button type="button" onClick={() => setModal({ type: 'none' })} style={closeBtnStyle}>
                    <X size={18} />
                  </button>
                </div>
                <input
                  type="text"
                  autoFocus
                  className="urdu-text"
                  placeholder="اردو میں نام لکھیں..."
                  value={inputVal}
                  onChange={(e) => setInputVal(e.target.value)}
                  style={{ ...inputStyle, marginTop: 12 }}
                />
                <button type="submit" style={{ ...primaryBtnStyle, marginTop: 14, width: '100%' }}>
                  محفوظ کریں
                </button>
              </form>
            )}

            {/* Spouse Link Modal */}
            {modal.type === 'spouse' && (
              <form onSubmit={handleSpouseSubmit}>
                <div style={modalHeaderStyle}>
                  <span className="urdu-text" style={{ fontWeight: 700, fontSize: 17 }}>
                    شریکِ حیات منتخب کریں
                  </span>
                  <button type="button" onClick={() => setModal({ type: 'none' })} style={closeBtnStyle}>
                    <X size={18} />
                  </button>
                </div>
                <p className="urdu-text" style={{ fontSize: 14, color: '#475569', marginTop: 4, marginBottom: 12 }}>
                  فرد: <strong>{modal.nodeName}</strong>
                </p>

                <label className="urdu-text" style={{ display: 'block', fontSize: 13, marginBottom: 6, color: '#334155' }}>
                  خاندان کے ٹری میں سے منتخب کریں:
                </label>
                <select
                  className="urdu-text"
                  value={spouseSelectId}
                  onChange={(e) => {
                    setSpouseSelectId(e.target.value);
                    if (e.target.value) setSpouseCustomName('');
                  }}
                  style={{ ...inputStyle, backgroundColor: '#fff', marginBottom: 12 }}
                >
                  <option value="">-- کوئی منتخب نہیں --</option>
                  {allFlatMembers
                    .filter((m) => m.id !== modal.nodeId)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name} {m.parentName ? `(${m.parentName})` : ''}
                      </option>
                    ))}
                </select>

                <label className="urdu-text" style={{ display: 'block', fontSize: 13, marginBottom: 6, color: '#334155' }}>
                  یا خاندان سے باہر کا نام لکھیں:
                </label>
                <input
                  type="text"
                  className="urdu-text"
                  placeholder="نام لکھیں (اختیاری)..."
                  value={spouseCustomName}
                  onChange={(e) => {
                    setSpouseCustomName(e.target.value);
                    if (e.target.value) setSpouseSelectId('');
                  }}
                  style={inputStyle}
                />

                <button type="submit" style={{ ...primaryBtnStyle, marginTop: 14, width: '100%' }}>
                  محفوظ کریں
                </button>
              </form>
            )}

            {/* Delete Confirm Modal */}
            {modal.type === 'delete' && (
              <div>
                <div style={modalHeaderStyle}>
                  <span className="urdu-text" style={{ fontWeight: 700, fontSize: 17, color: '#e11d48' }}>
                    حذف کرنے کی تصدیق
                  </span>
                  <button type="button" onClick={() => setModal({ type: 'none' })} style={closeBtnStyle}>
                    <X size={18} />
                  </button>
                </div>
                <p className="urdu-text" style={{ fontSize: 15, color: '#334155', marginTop: 10 }}>
                  کیا آپ واقعی <strong>{modal.nodeName}</strong> اور ان کے نیچے موجود تمام افراد کو حذف کرنا چاہتے ہیں؟
                </p>
                <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
                  <button
                    type="button"
                    onClick={() => setModal({ type: 'none' })}
                    style={{
                      flex: 1,
                      padding: '9px 12px',
                      borderRadius: 8,
                      border: '1px solid #cbd5e1',
                      backgroundColor: '#fff',
                      cursor: 'pointer',
                      fontWeight: 600,
                    }}
                  >
                    نہیں
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteConfirm}
                    style={{
                      flex: 1,
                      padding: '9px 12px',
                      borderRadius: 8,
                      border: 'none',
                      backgroundColor: '#e11d48',
                      color: '#fff',
                      cursor: 'pointer',
                      fontWeight: 600,
                    }}
                  >
                    ہاں، حذف کریں
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const cardActionBtn: React.CSSProperties = {
  width: 24,
  height: 24,
  borderRadius: 999,
  border: '2px solid #fff',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
  boxShadow: '0 2px 6px rgba(0,0,0,0.18)',
  padding: 0,
};

const jumpBtnStyle: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
  padding: '5px 10px',
  borderRadius: 8,
  border: '1px solid #cbd5e1',
  backgroundColor: '#fff',
  color: '#0f172a',
  fontSize: 12,
  fontWeight: 600,
  cursor: 'pointer',
};

const modalHeaderStyle: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
};

const closeBtnStyle: React.CSSProperties = {
  border: 'none',
  background: 'transparent',
  cursor: 'pointer',
  color: '#64748b',
  padding: 4,
};

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: 8,
  border: '1.5px solid #cbd5e1',
  fontSize: 15,
  outline: 'none',
};

const primaryBtnStyle: React.CSSProperties = {
  padding: '10px 14px',
  borderRadius: 8,
  border: 'none',
  backgroundColor: '#059669',
  color: '#fff',
  fontSize: 14,
  fontWeight: 600,
  cursor: 'pointer',
};
