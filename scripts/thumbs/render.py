import sys, os, runpy
here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here)
name, out = sys.argv[1], os.path.abspath(sys.argv[2])
name, *more = name.split(':') # coin:XRP:break
scene = runpy.run_path(os.path.join(here, 'scenes', name + '.py'))
scene['make'](out, '--prev' in sys.argv, '--tall' in sys.argv, *more)
