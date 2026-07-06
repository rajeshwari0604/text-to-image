import React, { useState, useEffect, useRef } from "react";

// API Base URL - points to the local Starlette backend
const API_URL = "http://localhost:5000";

// Custom SVG Chart component for zero-dependency interactive graphs
function SVGChart({ title, data, color }) {
  if (!data || data.length === 0) {
    return (
      <div style={{ padding: "20px", color: "var(--text-muted)", textAlign: "center" }}>
        No data logged yet
      </div>
    );
  }

  const width = 500;
  const height = 220;
  const padding = 40;

  const minVal = Math.min(...data);
  const maxVal = Math.max(...data);
  const range = maxVal - minVal || 1;

  // Add margin to graph limits
  const yMin = minVal - range * 0.1;
  const yMax = maxVal + range * 0.1;
  const yRange = yMax - yMin;

  const points = data.map((val, index) => {
    const x = padding + (index / (data.length - 1)) * (width - 2 * padding);
    const y = height - padding - ((val - yMin) / yRange) * (height - 2 * padding);
    return { x, y, val };
  });

  const pathD = points.reduce((acc, p, i) => {
    return i === 0 ? `M ${p.x} ${p.y}` : `${acc} L ${p.x} ${p.y}`;
  }, "");

  const areaD = `${pathD} L ${points[points.length - 1].x} ${height - padding} L ${points[0].x} ${height - padding} Z`;

  return (
    <div style={{ background: "rgba(255,255,255,0.01)", border: "1px solid var(--border-glass)", borderRadius: "var(--radius-md)", padding: "16px" }}>
      <h4 style={{ fontSize: "14px", fontWeight: "600", marginBottom: "12px", color: "var(--text-secondary)" }}>{title}</h4>
      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: "100%", height: "auto" }}>
        {/* Horizontal gridlines */}
        {[0, 0.25, 0.5, 0.75, 1].map((ratio, i) => {
          const y = padding + ratio * (height - 2 * padding);
          const gridVal = yMax - ratio * yRange;
          return (
            <g key={i}>
              <line x1={padding} y1={y} x2={width - padding} y2={y} stroke="rgba(255, 255, 255, 0.05)" strokeDasharray="3 3" />
              <text x={padding - 8} y={y + 4} fill="var(--text-muted)" fontSize="8" textAnchor="end">
                {gridVal.toFixed(2)}
              </text>
            </g>
          );
        })}

        {/* X-axis percentages */}
        {[0, 0.25, 0.5, 0.75, 1].map((ratio, i) => {
          const x = padding + ratio * (width - 2 * padding);
          return (
            <text key={i} x={x} y={height - padding + 15} fill="var(--text-muted)" fontSize="8" textAnchor="middle">
              {Math.round(ratio * 100)}%
            </text>
          );
        })}

        {/* Shaded Area under path */}
        <path d={areaD} fill={`url(#gradient-${title.replace(/\s+/g, '')})`} opacity="0.12" />

        {/* Graph Line */}
        <path d={pathD} fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />

        {/* Gradients */}
        <defs>
          <linearGradient id={`gradient-${title.replace(/\s+/g, '')}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} />
            <stop offset="100%" stopColor="transparent" />
          </linearGradient>
        </defs>
      </svg>
    </div>
  );
}

// Noise simulation helper component
function NoiseCanvas({ active }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!active) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    let animationId;

    const renderNoise = () => {
      const width = canvas.width;
      const height = canvas.height;
      const imgData = ctx.createImageData(width, height);
      const data = imgData.data;

      for (let i = 0; i < data.length; i += 4) {
        const noise = Math.random() * 255;
        data[i] = noise;     // R
        data[i+1] = noise;   // G
        data[i+2] = noise;   // B
        data[i+3] = 255;     // A
      }
      ctx.putImageData(imgData, 0, 0);
      animationId = requestAnimationFrame(renderNoise);
    };

    renderNoise();
    return () => cancelAnimationFrame(animationId);
  }, [active]);

  return <canvas ref={canvasRef} width="128" height="128" style={{ width: "100%", height: "100%", borderRadius: "var(--radius-md)" }} />;
}

export default function App() {
  const [activeTab, setActiveTab] = useState("generator");
  const [prompt, setPrompt] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [genStep, setGenStep] = useState(0);
  const [progress, setProgress] = useState(0);
  const [output, setOutput] = useState(null);

  const [metrics, setMetrics] = useState({ GENERATOR_LOSS: [], DISCRIMINATOR_LOSS: [], REAL_SCORES: [], FAKE_SCORES: [] });
  const [datasetSamples, setDatasetSamples] = useState([]);
  const [filterBreed, setFilterBreed] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeDetailImage, setActiveDetailImage] = useState(null);

  // Suggested prompts
  const suggestions = [
    "a fluffy white dog standing in the snow",
    "a black cat sitting on the floor",
    "a small black dog rolling in snow",
    "a hairless cat sitting on a blue background",
    "a brown and white puppy laying on the floor",
    "a shaggy dog standing in front of a fence"
  ];

  // Fetch metrics & dataset samples on mount
  useEffect(() => {
    fetch(`${API_URL}/api/metrics`)
      .then((res) => res.json())
      .then((data) => setMetrics(data))
      .catch((err) => console.error("Error fetching metrics:", err));

    fetch(`${API_URL}/api/dataset`)
      .then((res) => res.json())
      .then((data) => setDatasetSamples(data))
      .catch((err) => console.error("Error fetching dataset:", err));
  }, []);

  const handleGenerate = async (e) => {
    e.preventDefault();
    if (!prompt.trim() || isGenerating) return;

    setIsGenerating(true);
    setGenStep(0);
    setProgress(0);
    setOutput(null);

    // Call API immediately to fetch result
    let apiData = null;
    try {
      const res = await fetch(`${API_URL}/api/generate?prompt=${encodeURIComponent(prompt)}`);
      apiData = await res.json();
    } catch (err) {
      console.error("Error calling generation endpoint:", err);
    }

    // Run simulated steps with timeouts for premium feedback
    const intervalTime = 40; // ~2.5 seconds total
    const timer = setInterval(() => {
      setProgress((prev) => {
        const next = prev + 2;
        if (next >= 100) {
          clearInterval(timer);
          setTimeout(() => {
            setOutput(apiData);
            setIsGenerating(false);
          }, 400);
          return 100;
        }

        // Manage steps based on progress percent
        if (next < 25) setGenStep(0); // CLIP tokenization
        else if (next < 50) setGenStep(1); // CLIP embedding extraction
        else if (next < 75) setGenStep(2); // Latent space noise sampling
        else setGenStep(3); // GAN iteration layers

        return next;
      });
    }, intervalTime);
  };

  const getBlurStyle = () => {
    if (!isGenerating) return {};
    if (progress < 50) return { opacity: 0 };
    if (progress < 75) return { opacity: 0.3, filter: "blur(20px) contrast(1.5)" };
    const blur = 20 - ((progress - 75) / 25) * 20;
    return { opacity: 0.5 + ((progress - 75) / 25) * 0.5, filter: `blur(${blur}px)` };
  };

  const uniqueBreeds = Array.from(new Set(datasetSamples.map((x) => x.breed))).sort();

  const filteredSamples = datasetSamples.filter((sample) => {
    const matchesBreed = !filterBreed || sample.breed === filterBreed;
    const matchesQuery = !searchQuery || 
      sample.caption.toLowerCase().includes(searchQuery.toLowerCase()) ||
      sample.breed.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesBreed && matchesQuery;
  });

  return (
    <div className="app-container">
      {/* Header */}
      <div className="header">
        <span className="logo-icon">🎨</span>
        <h1>PET-GAN Dynamic Sandbox</h1>
        <p className="subtitle">
          An interactive text-to-image interface for GAN models trained on the Oxford-IIIT Pet Dataset. Generate synthetic pet shapes or explore training loss landscapes.
        </p>
      </div>

      {/* Tabs */}
      <div className="tab-nav">
        <button className={`tab-btn ${activeTab === "generator" ? "active" : ""}`} onClick={() => setActiveTab("generator")}>
          Generator
        </button>
        <button className={`tab-btn ${activeTab === "metrics" ? "active" : ""}`} onClick={() => setActiveTab("metrics")}>
          Loss Metrics
        </button>
        <button className={`tab-btn ${activeTab === "dataset" ? "active" : ""}`} onClick={() => setActiveTab("dataset")}>
          Dataset Explorer
        </button>
        <button className={`tab-btn ${activeTab === "architecture" ? "active" : ""}`} onClick={() => setActiveTab("architecture")}>
          Architecture
        </button>
      </div>

      {/* TABS CONTENT */}

      {/* Generator Tab */}
      {activeTab === "generator" && (
        <div className="grid-2">
          {/* Controls */}
          <div className="glass-panel" style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
            <h2 style={{ fontSize: "20px", fontWeight: "700" }}>Prompt Generator</h2>
            <p style={{ color: "var(--text-secondary)", fontSize: "14px", lineHeight: "1.5" }}>
              Input a text description describing a pet dog or cat breed (e.g. including actions like lying on grass, running in snow, or background settings). The CLIP model maps descriptions into the GAN latent space.
            </p>

            <form onSubmit={handleGenerate} className="glass-input-group">
              <input
                type="text"
                className="glass-input"
                placeholder="Describe a pet dog or cat..."
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                disabled={isGenerating}
              />
              <button type="submit" className="glass-button" disabled={isGenerating || !prompt.trim()}>
                {isGenerating ? (
                  <>
                    <span className="animate-spin">🌀</span> Generating...
                  </>
                ) : (
                  "Generate"
                )}
              </button>
            </form>

            {/* Suggestions */}
            <div>
              <h4 style={{ fontSize: "13px", color: "var(--text-muted)", marginBottom: "8px", fontWeight: "600" }}>SUGGESTED PROMPTS</h4>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                {suggestions.map((s, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setPrompt(s)}
                    disabled={isGenerating}
                    style={{
                      background: "rgba(255,255,255,0.03)",
                      border: "1px solid var(--border-glass)",
                      color: "var(--text-secondary)",
                      borderRadius: "20px",
                      padding: "6px 12px",
                      fontSize: "12px",
                      cursor: "pointer",
                      fontFamily: "var(--font-sans)",
                      transition: "all 0.2s ease"
                    }}
                    onMouseOver={(e) => (e.target.style.borderColor = "var(--primary)")}
                    onMouseOut={(e) => (e.target.style.borderColor = "var(--border-glass)")}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            {/* Simulated generation progress steps */}
            {isGenerating && (
              <div style={{ display: "flex", flexDirection: "column", gap: "12px", marginTop: "10px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px" }}>
                  <span style={{ color: "var(--primary)", fontWeight: "600" }}>GENERATION PIPELINE</span>
                  <span>{progress}%</span>
                </div>
                <div style={{ height: "4px", background: "rgba(255,255,255,0.04)", borderRadius: "2px", overflow: "hidden" }}>
                  <div style={{ width: `${progress}%`, height: "100%", background: "linear-gradient(90deg, var(--primary), var(--secondary))", transition: "width 0.1s ease" }} />
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "8px", fontSize: "13px", color: "var(--text-secondary)" }}>
                  <div style={{ display: "flex", gap: "8px", color: genStep >= 0 ? "var(--text-main)" : "var(--text-muted)" }}>
                    <span>{genStep > 0 ? "✓" : "⚡"}</span>
                    <span>CLIP tokenization ...</span>
                  </div>
                  <div style={{ display: "flex", gap: "8px", color: genStep >= 1 ? "var(--text-main)" : "var(--text-muted)" }}>
                    <span>{genStep > 1 ? "✓" : genStep === 1 ? "⚡" : "•"}</span>
                    <span>Extracting caption feature embeddings ...</span>
                  </div>
                  <div style={{ display: "flex", gap: "8px", color: genStep >= 2 ? "var(--text-main)" : "var(--text-muted)" }}>
                    <span>{genStep > 2 ? "✓" : genStep === 2 ? "⚡" : "•"}</span>
                    <span>Sampling latent space noise distribution ...</span>
                  </div>
                  <div style={{ display: "flex", gap: "8px", color: genStep >= 3 ? "var(--text-main)" : "var(--text-muted)" }}>
                    <span>{genStep === 3 ? "⚡" : "•"}</span>
                    <span>Resolving generator convolutional layers ...</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Output Display */}
          <div className="glass-panel" style={{ display: "flex", flexDirection: "column", gap: "20px", minHeight: "400px", justifyContent: "center", alignItems: "center" }}>
            {!isGenerating && !output && (
              <div style={{ textAlign: "center", padding: "40px 20px" }}>
                <div style={{ fontSize: "50px", marginBottom: "15px" }}>🖼️</div>
                <h3 style={{ fontSize: "18px", color: "var(--text-secondary)" }}>Awaiting Input</h3>
                <p style={{ color: "var(--text-muted)", fontSize: "14px", marginTop: "6px" }}>Write a text prompt and click Generate to run model synthesis.</p>
              </div>
            )}

            {/* Active generator canvas */}
            {isGenerating && (
              <div style={{ width: "300px", height: "300px", position: "relative", background: "#000", borderRadius: "var(--radius-md)", overflow: "hidden" }}>
                {progress < 75 ? (
                  <NoiseCanvas active={isGenerating} />
                ) : (
                  <>
                    <NoiseCanvas active={progress < 85} />
                    {apiData && (
                      <img
                        src={`${API_URL}${apiData.image_url}`}
                        alt="Simulated result"
                        style={{
                          position: "absolute",
                          top: 0,
                          left: 0,
                          width: "100%",
                          height: "100%",
                          objectFit: "cover",
                          transition: "all 0.1s ease",
                          ...getBlurStyle()
                        }}
                      />
                    )}
                  </>
                )}
              </div>
            )}

            {/* Output view */}
            {!isGenerating && output && (
              <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: "20px" }}>
                <div style={{ display: "flex", justifyContent: "center" }}>
                  <div style={{ width: "260px", height: "260px", borderRadius: "var(--radius-md)", overflow: "hidden", border: "1px solid var(--border-glass)", boxShadow: "0 8px 30px rgba(0,0,0,0.5)" }}>
                    <img src={`${API_URL}${output.image_url}`} alt="Generated pet" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  </div>
                </div>

                {/* Card metrics details */}
                <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                  <div>
                    <span style={{ fontSize: "11px", fontWeight: "600", textTransform: "uppercase", tracking: "0.05em", color: "var(--primary)" }}>Breed Match Result</span>
                    <h3 style={{ fontSize: "18px", marginTop: "2px" }}>{output.breed}</h3>
                  </div>

                  <p style={{ fontStyle: "italic", fontSize: "13px", color: "var(--text-secondary)", background: "rgba(255,255,255,0.02)", padding: "10px", borderRadius: "var(--radius-sm)", borderLeft: "2px solid var(--secondary)" }}>
                    "{output.caption}"
                  </p>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginTop: "5px" }}>
                    <div style={{ background: "rgba(255,255,255,0.02)", padding: "8px", borderRadius: "var(--radius-sm)" }}>
                      <div style={{ fontSize: "10px", color: "var(--text-muted)" }}>CLIP Similarity</div>
                      <div style={{ fontSize: "14px", fontWeight: "700", color: "var(--success)" }}>{output.match_score}%</div>
                    </div>
                    <div style={{ background: "rgba(255,255,255,0.02)", padding: "8px", borderRadius: "var(--radius-sm)" }}>
                      <div style={{ fontSize: "10px", color: "var(--text-muted)" }}>Generator Loss</div>
                      <div style={{ fontSize: "14px", fontWeight: "700", color: "var(--accent)" }}>{output.metrics.generator_loss}</div>
                    </div>
                    <div style={{ background: "rgba(255,255,255,0.02)", padding: "8px", borderRadius: "var(--radius-sm)" }}>
                      <div style={{ fontSize: "10px", color: "var(--text-muted)" }}>Discriminator Loss</div>
                      <div style={{ fontSize: "14px", fontWeight: "700" }}>{output.metrics.discriminator_loss}</div>
                    </div>
                    <div style={{ background: "rgba(255,255,255,0.02)", padding: "8px", borderRadius: "var(--radius-sm)" }}>
                      <div style={{ fontSize: "10px", color: "var(--text-muted)" }}>Inference Speed</div>
                      <div style={{ fontSize: "14px", fontWeight: "700", color: "var(--secondary)" }}>{output.metrics.time_ms} ms</div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Metrics Tab */}
      {activeTab === "metrics" && (
        <div className="glass-panel" style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          <div>
            <h2 style={{ fontSize: "20px", fontWeight: "700", marginBottom: "6px" }}>Training Loss & Score Charts</h2>
            <p style={{ color: "var(--text-secondary)", fontSize: "14px" }}>
              Visual landscape showing training progression extracted from [METRICS.json](file:///c:/Users/akell/OneDrive/Desktop/Text-image/Text-image/Code/Model/MODEL-02/METRICS.json). The loss values are downsampled to preserve performance while plotting epoch trends.
            </p>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "24px" }}>
            <SVGChart title="Generator Loss (G_Loss)" data={metrics.GENERATOR_LOSS} color="#8b5cf6" />
            <SVGChart title="Discriminator Loss (D_Loss)" data={metrics.DISCRIMINATOR_LOSS} color="#ec4899" />
            <SVGChart title="Discriminator Real Score (D(x))" data={metrics.REAL_SCORES} color="#10b981" />
            <SVGChart title="Discriminator Fake Score (D(G(z)))" data={metrics.FAKE_SCORES} color="#3b82f6" />
          </div>

          <div className="glass-card" style={{ marginTop: "10px" }}>
            <h4 style={{ fontSize: "14px", fontWeight: "600", marginBottom: "8px" }}>GAN Stability Summary</h4>
            <p style={{ fontSize: "13px", color: "var(--text-secondary)", lineHeight: "1.6" }}>
              The Generator Loss fluctuates as the discriminator gets stronger, typical of adversarial training setup.
              The Discriminator Real Scores hover near 0.9–0.99, showing that it classifies real Oxford dataset images correctly.
              Fake Scores started high and decreased, indicating that the Generator progressively learned features to create images that the Discriminator has difficulty distinguishing from the ground truth.
            </p>
          </div>
        </div>
      )}

      {/* Dataset Explorer Tab */}
      {activeTab === "dataset" && (
        <div className="glass-panel">
          <div style={{ marginBottom: "20px" }}>
            <h2 style={{ fontSize: "20px", fontWeight: "700", marginBottom: "6px" }}>Dataset Explorer</h2>
            <p style={{ color: "var(--text-secondary)", fontSize: "14px" }}>
              Browse the training samples from the **Oxford-IIIT Pet Dataset**. Select breed classes or search description captions to explore how CLIP binds them.
            </p>
          </div>

          {/* Filtering panels */}
          <div style={{ display: "flex", gap: "15px", marginBottom: "20px", flexWrap: "wrap" }}>
            <input
              type="text"
              className="glass-input"
              style={{ maxWidth: "300px", padding: "10px 15px" }}
              placeholder="Search captions/breeds..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />

            <select
              value={filterBreed}
              onChange={(e) => setFilterBreed(e.target.value)}
              style={{
                background: "rgba(255,255,255,0.04)",
                border: "1px solid var(--border-glass)",
                color: "#fff",
                borderRadius: "var(--radius-md)",
                padding: "0 15px",
                fontFamily: "var(--font-sans)",
                fontSize: "14px",
                outline: "none",
                cursor: "pointer"
              }}
            >
              <option value="" style={{ background: "#0a0b10" }}>All Breeds</option>
              {uniqueBreeds.map((breed, i) => (
                <option key={i} value={breed} style={{ background: "#0a0b10" }}>
                  {breed}
                </option>
              ))}
            </select>

            {(searchQuery || filterBreed) && (
              <button
                onClick={() => {
                  setSearchQuery("");
                  setFilterBreed("");
                }}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "var(--primary)",
                  cursor: "pointer",
                  fontSize: "14px"
                }}
              >
                Clear Filters
              </button>
            )}
          </div>

          {/* Image grid */}
          <div className="grid-gallery">
            {filteredSamples.map((sample, i) => (
              <div key={i} className="glass-card" onClick={() => setActiveDetailImage(sample)} style={{ cursor: "pointer", display: "flex", flexDirection: "column", gap: "10px" }}>
                <div style={{ width: "100%", height: "180px", borderRadius: "var(--radius-sm)", overflow: "hidden" }}>
                  <img src={`${API_URL}${sample.image_url}`} alt={sample.breed} style={{ width: "100%", height: "100%", objectFit: "cover", transition: "transform 0.3s ease" }} />
                </div>
                <div>
                  <span style={{ fontSize: "10px", color: "var(--primary)", fontWeight: "600", textTransform: "uppercase" }}>{sample.breed}</span>
                  <p style={{ fontSize: "12px", color: "var(--text-secondary)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginTop: "2px" }}>
                    {sample.caption}
                  </p>
                </div>
              </div>
            ))}

            {filteredSamples.length === 0 && (
              <div style={{ gridColumn: "1 / -1", textAlign: "center", padding: "40px", color: "var(--text-muted)" }}>
                No pet samples match your search criteria.
              </div>
            )}
          </div>

          {/* Image Modal details */}
          {activeDetailImage && (
            <div
              style={{
                position: "fixed",
                top: 0,
                left: 0,
                width: "100vw",
                height: "100vh",
                background: "rgba(0,0,0,0.85)",
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                zIndex: 999,
                backdropFilter: "blur(5px)"
              }}
              onClick={() => setActiveDetailImage(null)}
            >
              <div
                className="glass-panel"
                style={{ maxWidth: "500px", width: "90%", display: "flex", flexDirection: "column", gap: "20px" }}
                onClick={(e) => e.stopPropagation()}
              >
                <div style={{ width: "100%", height: "300px", borderRadius: "var(--radius-md)", overflow: "hidden" }}>
                  <img src={`${API_URL}${activeDetailImage.image_url}`} alt={activeDetailImage.breed} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                </div>
                <div>
                  <span style={{ fontSize: "11px", fontWeight: "600", textTransform: "uppercase", color: "var(--primary)" }}>Dataset Breed Class</span>
                  <h3 style={{ fontSize: "20px", marginTop: "2px", color: "#fff" }}>{activeDetailImage.breed}</h3>
                  <p style={{ marginTop: "12px", fontSize: "14px", color: "var(--text-secondary)", lineHeight: "1.5" }}>
                    <strong>Default Caption:</strong> "{activeDetailImage.caption}"
                  </p>
                  <p style={{ fontSize: "12px", color: "var(--text-muted)", marginTop: "15px" }}>
                    File Location: <code>/Data/images/images/{activeDetailImage.image_name}</code>
                  </p>
                </div>
                <button
                  className="glass-button"
                  onClick={() => setActiveDetailImage(null)}
                  style={{ alignSelf: "flex-end", padding: "8px 16px", fontSize: "14px" }}
                >
                  Close
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Model Architecture Tab */}
      {activeTab === "architecture" && (
        <div className="glass-panel" style={{ display: "flex", flexDirection: "column", gap: "30px" }}>
          <div>
            <h2 style={{ fontSize: "20px", fontWeight: "700", marginBottom: "6px" }}>GAN Neural Network Architectures</h2>
            <p style={{ color: "var(--text-secondary)", fontSize: "14px" }}>
              Detailed layers defined inside [DF-GAN.ipynb](file:///c:/Users/akell/OneDrive/Desktop/Text-image/Text-image/Code/Model/DF-GAN.ipynb) that train adversarially.
            </p>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "30px" }}>
            {/* Generator Architecture */}
            <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <h3 style={{ borderBottom: "1px solid var(--border-glass)", paddingBottom: "10px", color: "var(--primary)" }}>Generator Network</h3>
              <p style={{ fontSize: "13px", color: "var(--text-secondary)" }}>
                Receives a 128-dimensional random noise vector and projects it into a 128x128 pixel 3-channel (RGB) image using transposed convolutional operations.
              </p>

              <div style={{ background: "rgba(0,0,0,0.3)", borderRadius: "var(--radius-sm)", padding: "12px", fontSize: "12px", fontFamily: "monospace", display: "flex", flexDirection: "column", gap: "8px", border: "1px solid var(--border-glass)" }}>
                <div><strong>Input:</strong> Latent Vector (128x1x1)</div>
                <div style={{ paddingLeft: "15px", borderLeft: "2px solid var(--primary)" }}>
                  <div>ConvTranspose2d (128 → 512, k=4, s=1, p=0)</div>
                  <div style={{ color: "var(--text-muted)" }}>BatchNorm2d + LeakyReLU (0.2)</div>
                </div>
                <div style={{ paddingLeft: "15px", borderLeft: "2px solid var(--primary)" }}>
                  <div>ConvTranspose2d (512 → 256, k=4, s=2, p=1)</div>
                  <div style={{ color: "var(--text-muted)" }}>BatchNorm2d + LeakyReLU (0.2)</div>
                </div>
                <div style={{ paddingLeft: "15px", borderLeft: "2px solid var(--primary)" }}>
                  <div>ConvTranspose2d (256 → 128, k=4, s=2, p=1)</div>
                  <div style={{ color: "var(--text-muted)" }}>BatchNorm2d + LeakyReLU (0.2)</div>
                </div>
                <div style={{ paddingLeft: "15px", borderLeft: "2px solid var(--primary)" }}>
                  <div>ConvTranspose2d (128 → 64, k=4, s=2, p=1)</div>
                  <div style={{ color: "var(--text-muted)" }}>BatchNorm2d + LeakyReLU (0.2)</div>
                </div>
                <div style={{ paddingLeft: "15px", borderLeft: "2px solid var(--primary)" }}>
                  <div>ConvTranspose2d (64 → 32, k=4, s=2, p=1)</div>
                  <div style={{ color: "var(--text-muted)" }}>BatchNorm2d + LeakyReLU (0.2)</div>
                </div>
                <div style={{ paddingLeft: "15px", borderLeft: "2px solid var(--primary)" }}>
                  <div>ConvTranspose2d (32 → 3, k=4, s=2, p=1)</div>
                  <div style={{ color: "var(--accent)" }}>Activation: Tanh()</div>
                </div>
                <div><strong>Output:</strong> Synthetic Image (3x128x128)</div>
              </div>
            </div>

            {/* Discriminator Architecture */}
            <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <h3 style={{ borderBottom: "1px solid var(--border-glass)", paddingBottom: "10px", color: "var(--accent)" }}>Discriminator Network</h3>
              <p style={{ fontSize: "13px", color: "var(--text-secondary)" }}>
                Receives either a ground truth pet image or a generated image (3x128x128) and runs convolutional layers down to a single probability score (0 to 1).
              </p>

              <div style={{ background: "rgba(0,0,0,0.3)", borderRadius: "var(--radius-sm)", padding: "12px", fontSize: "12px", fontFamily: "monospace", display: "flex", flexDirection: "column", gap: "8px", border: "1px solid var(--border-glass)" }}>
                <div><strong>Input:</strong> Real or Fake Image (3x128x128)</div>
                <div style={{ paddingLeft: "15px", borderLeft: "2px solid var(--accent)" }}>
                  <div>Conv2d (3 → 32, k=4, s=2, p=1)</div>
                  <div style={{ color: "var(--text-muted)" }}>BatchNorm2d + LeakyReLU (0.2)</div>
                </div>
                <div style={{ paddingLeft: "15px", borderLeft: "2px solid var(--accent)" }}>
                  <div>Conv2d (32 → 64, k=4, s=2, p=1)</div>
                  <div style={{ color: "var(--text-muted)" }}>BatchNorm2d + LeakyReLU (0.2)</div>
                </div>
                <div style={{ paddingLeft: "15px", borderLeft: "2px solid var(--accent)" }}>
                  <div>Conv2d (64 → 128, k=4, s=2, p=1)</div>
                  <div style={{ color: "var(--text-muted)" }}>BatchNorm2d + LeakyReLU (0.2)</div>
                </div>
                <div style={{ paddingLeft: "15px", borderLeft: "2px solid var(--accent)" }}>
                  <div>Conv2d (128 → 256, k=4, s=2, p=1)</div>
                  <div style={{ color: "var(--text-muted)" }}>BatchNorm2d + LeakyReLU (0.2)</div>
                </div>
                <div style={{ paddingLeft: "15px", borderLeft: "2px solid var(--accent)" }}>
                  <div>Conv2d (256 → 512, k=4, s=2, p=1)</div>
                  <div style={{ color: "var(--text-muted)" }}>BatchNorm2d + LeakyReLU (0.2)</div>
                </div>
                <div style={{ paddingLeft: "15px", borderLeft: "2px solid var(--accent)" }}>
                  <div>Conv2d (512 → 1, k=4, s=1, p=0)</div>
                  <div style={{ color: "var(--primary)" }}>Flatten() + Sigmoid()</div>
                </div>
                <div><strong>Output:</strong> Authenticity score (Scalar 0 to 1)</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
