from flask import Flask, render_template, jsonify, request
import requests
import xml.etree.ElementTree as ET
from bs4 import BeautifulSoup
import re
import time

app = Flask(__name__)

# Simple in-memory cache
cache = {
    "data": None,
    "timestamp": 0
}
CACHE_DURATION = 300 # 5 minutes

def parse_release_notes():
    url = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
    try:
        response = requests.get(url, timeout=10)
        response.raise_for_status()
        xml_content = response.content
    except Exception as e:
        print(f"Error fetching RSS: {e}")
        return []

    try:
        root = ET.fromstring(xml_content)
        namespace = {'atom': 'http://www.w3.org/2005/Atom'}
        
        entries = []
        for entry in root.findall('atom:entry', namespace):
            date_str = entry.find('atom:title', namespace).text
            link_el = entry.find('atom:link[@rel="alternate"]', namespace)
            if link_el is None:
                link_el = entry.find('atom:link', namespace)
            link = link_el.attrib.get('href') if link_el is not None else ""
            
            content_el = entry.find('atom:content', namespace)
            content_html = content_el.text if content_el is not None else ""
            
            updates = parse_entry_html(content_html, date_str, link)
            entries.extend(updates)
            
        return entries
    except Exception as e:
        print(f"Error parsing RSS XML: {e}")
        return []

def parse_entry_html(html_content, date_str, base_link):
    if not html_content:
        return []
        
    soup = BeautifulSoup(html_content, 'html.parser')
    updates = []
    
    current_type = "Update"
    current_content_elements = []
    
    for el in soup.contents:
        if el.name == 'h3':
            if current_content_elements:
                updates.append(create_update_dict(date_str, current_type, current_content_elements, base_link))
                current_content_elements = []
            current_type = el.get_text().strip()
        else:
            if isinstance(el, str) and not el.strip():
                continue
            current_content_elements.append(el)
            
    if current_content_elements or current_type != "Update":
        updates.append(create_update_dict(date_str, current_type, current_content_elements, base_link))
        
    return updates

def create_update_dict(date_str, update_type, content_elements, base_link):
    html_parts = []
    text_parts = []
    
    for el in content_elements:
        html_parts.append(str(el))
        if hasattr(el, 'get_text'):
            text_parts.append(el.get_text().strip())
        else:
            text_parts.append(str(el).strip())
            
    content_html = "".join(html_parts).strip()
    content_text = " ".join(text_parts).strip()
    content_text = re.sub(r'\s+', ' ', content_text)
    
    # Clean up base link and attach type-specific fragment anchor
    base_clean = base_link.split('#')[0]
    anchor = date_str.replace(' ', '_').replace(',', '') + "_" + update_type
    link = f"{base_clean}#{anchor}"
    
    return {
        "date": date_str,
        "type": update_type,
        "content_html": content_html,
        "content_text": content_text,
        "link": link
    }

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/release-notes')
def get_release_notes():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    now = time.time()
    
    if force_refresh or cache["data"] is None or (now - cache["timestamp"]) > CACHE_DURATION:
        notes = parse_release_notes()
        if notes:
            cache["data"] = notes
            cache["timestamp"] = now
        else:
            # If fetch fails but we have cached data, fall back to cache
            if cache["data"] is not None:
                return jsonify({
                    "notes": cache["data"],
                    "source": "cache_fallback",
                    "error": "Failed to fetch fresh data, showing cached notes."
                })
            return jsonify({"notes": [], "error": "Failed to fetch release notes."}), 500
            
    return jsonify({
        "notes": cache["data"],
        "source": "cache" if not force_refresh else "fresh",
        "last_updated": time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(cache["timestamp"]))
    })

if __name__ == '__main__':
    app.run(debug=True, port=5000)
