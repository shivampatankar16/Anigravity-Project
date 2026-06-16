import os
import re
import time
import json
import logging
import xml.etree.ElementTree as ET
import requests
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
CACHE_FILE = "feed_cache.json"
CACHE_DURATION_SECS = 600  # 10 minutes cache duration

def clean_html_for_text(html_content):
    """
    Convert HTML content to plain text.
    Strips tags, normalizes spacing, and formats links simply.
    """
    if not html_content:
        return ""
    # Replace links with text (href) format if possible
    text = re.sub(r'<a\s+[^>]*href="([^"]+)"[^>]*>(.*?)</a>', r'\2 (\1)', html_content)
    text = re.sub(r'<[^>]+>', '', text)
    # Decode HTML entities if any
    text = text.replace('&nbsp;', ' ').replace('&amp;', '&').replace('&lt;', '<').replace('&gt;', '>').replace('&quot;', '"')
    # Normalize whitespace
    text = ' '.join(text.split())
    return text

def parse_xml_feed(xml_data):
    """
    Parses BigQuery release notes Atom feed XML.
    Splits daily entries into individual release items.
    """
    root = ET.fromstring(xml_data)
    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    
    parsed_items = []
    
    for entry in root.findall('atom:entry', ns):
        date_str = entry.find('atom:title', ns).text
        updated = entry.find('atom:updated', ns).text
        entry_id = entry.find('atom:id', ns).text
        
        # Link
        link_elem = entry.find("atom:link[@rel='alternate']", ns)
        if link_elem is None:
            link_elem = entry.find("atom:link", ns)
        link_href = link_elem.attrib.get('href') if link_elem is not None else ""
        
        # Content HTML
        content_elem = entry.find('atom:content', ns)
        content_html = content_elem.text if content_elem is not None else ""
        
        if not content_html:
            continue
            
        # Split daily content by <h3> headers to isolate individual updates
        parts = re.split(r'<h3>(.*?)</h3>', content_html)
        
        if len(parts) > 1:
            item_index = 0
            for i in range(1, len(parts), 2):
                type_str = parts[i].strip()
                html_content = parts[i+1].strip() if i+1 < len(parts) else ""
                
                text_only = clean_html_for_text(html_content)
                
                # Make a unique ID for this specific update item
                item_id = f"{entry_id}#{item_index}"
                
                parsed_items.append({
                    'id': item_id,
                    'date': date_str,
                    'timestamp': updated,
                    'link': link_href,
                    'type': type_str,
                    'html': html_content,
                    'text': text_only
                })
                item_index += 1
        else:
            text_only = clean_html_for_text(content_html)
            parsed_items.append({
                'id': f"{entry_id}#0",
                'date': date_str,
                'timestamp': updated,
                'link': link_href,
                'type': 'General',
                'html': content_html,
                'text': text_only
            })
            
    return parsed_items

def get_release_notes(force_refresh=False):
    """
    Retrieves release notes. Uses local cache if valid, otherwise fetches from Google feed.
    """
    now = time.time()
    
    # Check if cache exists and is fresh
    if not force_refresh and os.path.exists(CACHE_FILE):
        try:
            with open(CACHE_FILE, 'r', encoding='utf-8') as f:
                cache_data = json.load(f)
            
            cache_time = cache_data.get('cached_at', 0)
            if now - cache_time < CACHE_DURATION_SECS:
                logger.info("Serving release notes from local cache.")
                return cache_data.get('items', []), False, cache_time
        except Exception as e:
            logger.error(f"Error reading cache: {e}")
            
    # Fetch from source
    logger.info("Fetching fresh release notes from Google Cloud Feeds...")
    try:
        headers = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AntigravityFeedReader/1.0'}
        response = requests.get(FEED_URL, headers=headers, timeout=10)
        response.raise_for_status()
        
        items = parse_xml_feed(response.content)
        
        # Save to cache
        cache_data = {
            'cached_at': now,
            'items': items
        }
        with open(CACHE_FILE, 'w', encoding='utf-8') as f:
            json.dump(cache_data, f, ensure_ascii=False, indent=2)
            
        return items, True, now
    except Exception as e:
        logger.error(f"Error fetching/parsing feed: {e}")
        
        # Fallback to expired cache if available
        if os.path.exists(CACHE_FILE):
            try:
                with open(CACHE_FILE, 'r', encoding='utf-8') as f:
                    cache_data = json.load(f)
                logger.warning("Fetch failed. Serving expired cache as fallback.")
                return cache_data.get('items', []), False, cache_data.get('cached_at', 0)
            except Exception:
                pass
                
        raise e

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/release-notes')
def api_release_notes():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    try:
        items, is_fresh, cached_at = get_release_notes(force_refresh=force_refresh)
        return jsonify({
            'success': True,
            'is_fresh': is_fresh,
            'cached_at': cached_at,
            'items': items
        })
    except Exception as e:
        logger.error(f"API Error: {e}")
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

if __name__ == '__main__':
    # Start the Flask app locally on port 5000
    app.run(debug=True, port=5000)
