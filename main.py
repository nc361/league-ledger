from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates

app = FastAPI(title="League Ledger")

app.mount("/static", StaticFiles(directory="static"), name="static")
templates = Jinja2Templates(directory="templates")

VALID_SPORTS = {
    "nba": "NBA",
    "nfl": "NFL",
    "wnba": "WNBA",
    "favorites": "Favorites"
}

@app.get("/", response_class=HTMLResponse)
async def home(request: Request):
    return templates.TemplateResponse(request=request, name="index.html")

@app.get("/sport/{league}", response_class=HTMLResponse)
async def sport_hub(request: Request, league: str):
    key = league.lower()
    if key not in VALID_SPORTS:
        raise HTTPException(status_code=404, detail="League not found")
    return templates.TemplateResponse(
        request=request,
        name="sport.html",
        context={"league_key": key, "league_name": VALID_SPORTS[key]}
    )

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=4180, reload=True)
