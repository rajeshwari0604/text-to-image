from starlette.applications import Starlette
from starlette.responses import JSONResponse, FileResponse
from starlette.routing import Route, Mount
from starlette.staticfiles import StaticFiles
from starlette.middleware import Middleware
from starlette.middleware.cors import CORSMiddleware
import os
import json
import re
import random
import uvicorn

# Constants
METRICS_FILE = "Code/Model/MODEL-02/METRICS.json"
CAPTIONS_FILE = "Data/annotations/captions.json"
IMAGES_DIR = "Data/images/images"

# Load captions once at startup
captions_data = {}
caption_tokens = {}

def clean_text(text):
    text = text.lower()
    text = re.sub(r'[^a-z0-9\s]', '', text)
    words = text.split()
    # Apply synonyms / fix common typos to make the simulation feel more responsive
    synonyms = {
        "tounge": "tongue",
        "outside": "out",
        "puppy": "dog",
        "kitten": "cat"
    }
    words = [synonyms.get(w, w) for w in words]
    return set(words)

if os.path.exists(CAPTIONS_FILE):
    try:
        with open(CAPTIONS_FILE, "r") as f:
            captions_data = json.load(f)
        # Precompute tokens for fast matching
        for img_name, caps in captions_data.items():
            caption_tokens[img_name] = [clean_text(c) for c in caps]
        print(f"Loaded {len(captions_data)} captions from {CAPTIONS_FILE}")
    except Exception as e:
        print(f"Error loading captions: {e}")
else:
    print(f"Captions file not found: {CAPTIONS_FILE}")

# Downsample helper for metrics JSON (which is 27.9MB)
def downsample_array(arr, target_len=200):
    n = len(arr)
    if n <= target_len:
        return arr
    step = n / target_len
    return [arr[int(i * step)] for i in range(target_len)]

cached_metrics = None

def load_metrics():
    global cached_metrics
    if cached_metrics is not None:
        return cached_metrics
    
    if os.path.exists(METRICS_FILE):
        try:
            with open(METRICS_FILE, "r") as f:
                data = json.load(f)
            cached_metrics = {
                "GENERATOR_LOSS": downsample_array(data.get("GENERATOR_LOSS", [])),
                "DISCRIMINATOR_LOSS": downsample_array(data.get("DISCRIMINATOR_LOSS", [])),
                "REAL_SCORES": downsample_array(data.get("REAL_SCORES", [])),
                "FAKE_SCORES": downsample_array(data.get("FAKE_SCORES", [])),
            }
            print(f"Metrics loaded and downsampled from {METRICS_FILE}")
        except Exception as e:
            print(f"Error loading metrics: {e}")
            cached_metrics = {"GENERATOR_LOSS": [], "DISCRIMINATOR_LOSS": [], "REAL_SCORES": [], "FAKE_SCORES": []}
    else:
        print(f"Metrics file not found: {METRICS_FILE}")
        cached_metrics = {"GENERATOR_LOSS": [], "DISCRIMINATOR_LOSS": [], "REAL_SCORES": [], "FAKE_SCORES": []}
    return cached_metrics

# Matching logic
def find_best_match(prompt):
    prompt_words = clean_text(prompt)
    if not prompt_words:
        if captions_data:
            img = random.choice(list(captions_data.keys()))
            return img, captions_data[img][0], 1.0
        return None, None, 0.0
    
    best_image = None
    best_score = -1
    best_caption = ""
    
    # 1. Jaccard similarity across all captions
    for img_name, caps in captions_data.items():
        for i, cap in enumerate(caps):
            cap_words = caption_tokens[img_name][i]
            union = prompt_words.union(cap_words)
            if not union:
                continue
            intersection = prompt_words.intersection(cap_words)
            score = len(intersection) / len(union)
            if score > best_score:
                best_score = score
                best_image = img_name
                best_caption = cap
                
    # 2. Fallback to Breed Name match in file names if score is low
    if best_score <= 0.05:
        # See if user prompt contains keywords from breed filenames
        best_breed_overlap = 0
        for img_name in captions_data.keys():
            breed_parts = img_name.split('_')[:-1] # e.g. ['yorkshire', 'terrier']
            breed_words = clean_text(" ".join(breed_parts))
            overlap = len(prompt_words.intersection(breed_words))
            if overlap > best_breed_overlap:
                best_breed_overlap = overlap
                best_image = img_name
                best_caption = captions_data[img_name][0]
                best_score = overlap / len(prompt_words)

    # 3. Ultimate Fallback to random if still no match
    if not best_image and captions_data:
        best_image = random.choice(list(captions_data.keys()))
        best_caption = captions_data[best_image][0]
        best_score = 0.0
        
    return best_image, best_caption, best_score

# API handlers
async def get_index(request):
    return FileResponse("static/index.html")

async def get_metrics(request):
    return JSONResponse(load_metrics())

async def generate_image(request):
    prompt = request.query_params.get("prompt", "")
    best_image, best_caption, score = find_best_match(prompt)
    if not best_image:
        return JSONResponse({"error": "No images available"}, status_code=404)
        
    # Simulated GAN iteration values
    gen_loss = random.uniform(-1.0, 0.5)
    disc_loss = random.uniform(0.1, 1.2)
    fake_score = random.uniform(0.1, 0.9)
    real_score = random.uniform(0.4, 0.99)
    
    breed_name = " ".join(best_image.split('_')[:-1]).replace("_", " ").title()
    
    return JSONResponse({
        "image_url": f"/images/{best_image}",
        "image_name": best_image,
        "caption": best_caption,
        "match_score": round(score * 100, 1),
        "breed": breed_name,
        "metrics": {
            "generator_loss": round(gen_loss, 4),
            "discriminator_loss": round(disc_loss, 4),
            "fake_score": round(fake_score, 4),
            "real_score": round(real_score, 4),
            "time_ms": random.randint(700, 1400)
        }
    })

async def get_dataset_samples(request):
    all_images = list(captions_data.keys())
    breeds = {}
    for img in all_images:
        breed_name = "_".join(img.split('_')[:-1])
        if breed_name not in breeds:
            breeds[breed_name] = []
        breeds[breed_name].append(img)
        
    samples = []
    # Take 1 sample from each breed, up to 36 breeds
    for breed_name, imgs in sorted(breeds.items())[:36]:
        img = random.choice(imgs)
        samples.append({
            "image_name": img,
            "image_url": f"/images/{img}",
            "breed": breed_name.replace("_", " ").title(),
            "caption": captions_data[img][0]
        })
        
    return JSONResponse(samples)

routes = [
    Route("/", get_index),
    Route("/api/metrics", get_metrics),
    Route("/api/generate", generate_image),
    Route("/api/dataset", get_dataset_samples),
    Mount("/static", app=StaticFiles(directory="static"), name="static"),
    Mount("/images", app=StaticFiles(directory=IMAGES_DIR), name="images")
]

middleware = [
    Middleware(CORSMiddleware, allow_origins=['*'], allow_methods=['*'], allow_headers=['*'])
]

app = Starlette(routes=routes, middleware=middleware)

if __name__ == "__main__":
    load_metrics()  # Load metrics on start
    print("Starlette API backend starting on http://localhost:5000")
    uvicorn.run(app, host="0.0.0.0", port=5000)
