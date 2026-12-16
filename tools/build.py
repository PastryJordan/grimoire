#!/usr/bin/env python3
"""Writes sw.js: a fresh version stamp plus the list of files the app needs offline.
Run after every change, before committing:  python3 tools/build.py"""
import hashlib,json,os
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
files=['./','index.html','grim.js','manifest.webmanifest','vendor/jspdf.umd.min.js','vendor/fonts.css']
for d in ['vendor/fonts','icons','cards']:
    files+=sorted(f'{d}/{f}' for f in os.listdir(os.path.join(root,d)))
h=hashlib.sha256()
for f in files[1:]:h.update(open(os.path.join(root,f),'rb').read())
ver=h.hexdigest()[:10]
t=open(os.path.join(root,'tools/sw.template.js')).read()
open(os.path.join(root,'sw.js'),'w').write(t.replace("'__VERSION__'",repr(ver)).replace('__SHELL__',json.dumps(files)))
print('sw.js version',ver,'·',len(files),'files')
